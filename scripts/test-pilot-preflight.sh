#!/usr/bin/env bash
set -Eeuo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
had_env=0
original_mode=""
if [[ -e "$repo_root/.env" ]]; then
  had_env=1
  original_mode="$(stat -c '%a' "$repo_root/.env")"
  cp "$repo_root/.env" "$tmp/original.env"
fi
cleanup() {
  if (( had_env == 1 )); then
    cp "$tmp/original.env" "$repo_root/.env"
    chmod "$original_mode" "$repo_root/.env"
  else
    rm -f "$repo_root/.env"
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT

mkdir -p "$tmp/bin"
cat > "$tmp/bin/docker" <<'MOCK'
#!/usr/bin/env bash
set -Eeuo pipefail
case "${1:-} ${2:-}" in
  "info ") exit 0 ;;
  "compose version"|"compose config") exit 0 ;;
  *) echo "Unexpected docker invocation: $*" >&2; exit 2 ;;
esac
MOCK
chmod +x "$tmp/bin/docker"
export PATH="$tmp/bin:$PATH"

write_valid_env() {
  cat > "$repo_root/.env" <<'ENV'
POSTGRES_PASSWORD=test-secret
JWT_SECRET=test-secret
MUSE_BRIDGE_API_KEY=test-secret
PIL_RUNTIME_API_KEY=test-secret
SMTP_CREDENTIALS_ENCRYPTION_KEY=test-secret
ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY=test-secret
ENV
  chmod 600 "$repo_root/.env"
}

write_valid_env
bash "$repo_root/scripts/pilot-preflight.sh" > "$tmp/pass.log"
grep -Fq "PREFLIGHT PASSED" "$tmp/pass.log"

# Missing/placeholder secrets must fail before any deployment action.
sed -i 's/^JWT_SECRET=.*/JWT_SECRET=GENERER_EN_LANG_HEX_NOEGLE/' "$repo_root/.env"
if bash "$repo_root/scripts/pilot-preflight.sh" > "$tmp/fail.log" 2>&1; then
  echo "Expected preflight to reject an example secret." >&2
  exit 1
fi
grep -Fq "JWT_SECRET is missing, empty, or still an example placeholder" "$tmp/fail.log"

# Group/world-readable configuration must fail.
write_valid_env
chmod 644 "$repo_root/.env"
if bash "$repo_root/scripts/pilot-preflight.sh" > "$tmp/permissions.log" 2>&1; then
  echo "Expected preflight to reject insecure .env permissions." >&2
  exit 1
fi
grep -Fq ".env must not be readable or writable by group/others" "$tmp/permissions.log"

echo "Ubuntu pilot preflight tests passed."
