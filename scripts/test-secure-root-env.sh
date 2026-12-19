#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this test with sudo." >&2
  exit 2
fi

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/lib/secure-root-env.sh
source "$repo_root/scripts/lib/secure-root-env.sh"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
chmod 700 "$tmp"

mkdir "$tmp/secure"
chmod 700 "$tmp/secure"
printf 'JWT_SECRET=fixture\n' > "$tmp/example.env"

# New files are created as root:root with mode 0600.
pil_create_root_env_file "$tmp/secure/.env" "$tmp/example.env"
[[ "$(stat -c '%u:%g:%a' "$tmp/secure/.env")" == "0:0:600" ]]
cmp -s "$tmp/example.env" "$tmp/secure/.env"

# Existing regular files are normalized to root ownership and mode 0600.
printf 'JWT_SECRET=existing\n' > "$tmp/secure/existing.env"
chown 65534:65534 "$tmp/secure/existing.env"
chmod 644 "$tmp/secure/existing.env"
pil_secure_root_env_file "$tmp/secure/existing.env"
[[ "$(stat -c '%u:%g:%a' "$tmp/secure/existing.env")" == "0:0:600" ]]

# A symlink must be rejected without changing its target.
printf 'do-not-touch\n' > "$tmp/sentinel"
chmod 644 "$tmp/sentinel"
ln -s "$tmp/sentinel" "$tmp/secure/link.env"
if pil_secure_root_env_file "$tmp/secure/link.env" 2>/dev/null; then
  echo "Expected symlinked .env to be rejected." >&2
  exit 1
fi
[[ "$(stat -c '%a' "$tmp/sentinel")" == "644" ]]
[[ "$(cat "$tmp/sentinel")" == "do-not-touch" ]]

# A group/world-writable parent must be rejected before file changes.
mkdir "$tmp/writable"
chmod 777 "$tmp/writable"
printf 'JWT_SECRET=unsafe\n' > "$tmp/writable/.env"
if pil_secure_root_env_file "$tmp/writable/.env" 2>/dev/null; then
  echo "Expected writable .env parent to be rejected." >&2
  exit 1
fi
[[ "$(stat -c '%a' "$tmp/writable/.env")" == "644" ]]

# A repository owned by a different, non-sudo account is not trusted.
mkdir "$tmp/other-owner"
chown 65534:65534 "$tmp/other-owner"
chmod 700 "$tmp/other-owner"
printf 'JWT_SECRET=untrusted-owner\\n' > "$tmp/other-owner/.env"
if SUDO_UID=12345 pil_secure_root_env_file "$tmp/other-owner/.env" 2>/dev/null; then
  echo "Expected .env under another user's directory to be rejected." >&2
  exit 1
fi
[[ "$(stat -c '%u:%a' "$tmp/other-owner/.env")" == "0:644" ]]

echo "Root-owned Compose .env guard tests passed."
