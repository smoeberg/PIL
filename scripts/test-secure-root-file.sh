#!/usr/bin/env bash
set -Eeuo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'sudo rm -rf "$tmp"' EXIT

mkdir -p "$tmp/secure" "$tmp/writable"
printf 'secret=value\n' > "$tmp/secure/env"
ln -s "$tmp/secure/env" "$tmp/secure/env-link"
sudo chown -R root:root "$tmp/secure"
sudo install -d -o root -g root -m 777 "$tmp/writable"
sudo install -o root -g root -m 600 /dev/null "$tmp/writable/env"

sudo bash -c '
  set -Eeuo pipefail
  source "$1"
  pil_secure_root_file "$2"
' _ "$repo_root/scripts/lib/secure-root-file.sh" "$tmp/secure/env"
[[ "$(stat -c '%u:%a' "$tmp/secure/env")" == "0:600" ]]

if sudo bash -c '
  set -Eeuo pipefail
  source "$1"
  pil_secure_root_file "$2"
' _ "$repo_root/scripts/lib/secure-root-file.sh" "$tmp/secure/env-link"; then
  echo "ERROR: symlinked secret file was accepted." >&2
  exit 1
fi

if sudo bash -c '
  set -Eeuo pipefail
  source "$1"
  pil_secure_root_file "$2"
' _ "$repo_root/scripts/lib/secure-root-file.sh" "$tmp/writable/env"; then
  echo "ERROR: secret file in a world-writable directory was accepted." >&2
  exit 1
fi

echo "Root-owned secret file guard tests passed."
