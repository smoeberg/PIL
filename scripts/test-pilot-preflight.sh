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
  rm -f "$repo_root/.env"
  if (( had_env == 1 )); then
    cp "$tmp/original.env" "$repo_root/.env"
    chmod "$original_mode" "$repo_root/.env"
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT

mkdir -p "$tmp/bin"
cat > "$tmp/bin/docker" <<'MOCK'
#!/usr/bin/env bash
set -Eeuo pipefail
case "$*" in
  "info") exit 0 ;;
  "compose version"|"compose config --quiet") exit 0 ;;
  "compose ps -q "*)
    service="${4:-}"
    if [[ "${PREFLIGHT_MISSING_SERVICE:-}" != "$service" ]]; then
      echo "fake-container-id"
    fi
    ;;
  "inspect --format "*)
    echo "${PREFLIGHT_CONTAINER_STATE:-running healthy}"
    ;;
  *) echo "Unexpected docker invocation: $*" >&2; exit 2 ;;
esac
MOCK
chmod +x "$tmp/bin/docker"
cat > "$tmp/bin/stat" <<'MOCK'
#!/usr/bin/env bash
set -Eeuo pipefail
if [[ "${*: -1}" == "${PREFLIGHT_REPO_ROOT}/.env" && "$1" == "-c" && "$2" == "%u:%g" ]]; then
  echo "${PREFLIGHT_ENV_OWNER:-0:0}"
  exit 0
fi
exec /usr/bin/stat "$@"
MOCK
chmod +x "$tmp/bin/stat"
export PREFLIGHT_REPO_ROOT="$repo_root"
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

# Optional runtime inspection must pass for a healthy nine-service stack.
bash "$repo_root/scripts/pilot-preflight.sh" --check-stack > "$tmp/stack-pass.log"
grep -Fq "Compose service is running and healthy: postgres" "$tmp/stack-pass.log"
grep -Fq "PREFLIGHT PASSED" "$tmp/stack-pass.log"

# A missing service must fail, without attempting to start or change it.
if PREFLIGHT_MISSING_SERVICE=worker bash "$repo_root/scripts/pilot-preflight.sh" --check-stack > "$tmp/stack-fail.log" 2>&1; then
  echo "Expected stack preflight to reject a missing worker container." >&2
  exit 1
fi
grep -Fq "Compose service has no container: worker" "$tmp/stack-fail.log"

# An unhealthy service must fail.
if PREFLIGHT_CONTAINER_STATE="running unhealthy" bash "$repo_root/scripts/pilot-preflight.sh" --check-stack > "$tmp/unhealthy.log" 2>&1; then
  echo "Expected preflight to reject an unhealthy container." >&2
  exit 1
fi
grep -Fq "Compose service is not healthy: postgres (running unhealthy)" "$tmp/unhealthy.log"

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

# A non-root-owned .env must be rejected before secrets or Compose are read.
write_valid_env
if PREFLIGHT_ENV_OWNER=1000:1000 bash "$repo_root/scripts/pilot-preflight.sh" > "$tmp/owner.log" 2>&1; then
  echo "Expected preflight to reject a non-root-owned .env." >&2
  exit 1
fi
grep -Fq ".env must be owned by root:root (actual owner: 1000:1000)" "$tmp/owner.log"

# A symlink must be rejected before Compose can read its target.
rm -f "$repo_root/.env"
write_valid_env
mv "$repo_root/.env" "$tmp/env-target"
ln -s "$tmp/env-target" "$repo_root/.env"
if bash "$repo_root/scripts/pilot-preflight.sh" > "$tmp/symlink.log" 2>&1; then
  echo "Expected preflight to reject a symlinked .env." >&2
  exit 1
fi
grep -Fq ".env must be a regular file, not a symlink" "$tmp/symlink.log"
rm -f "$repo_root/.env"

echo "Ubuntu pilot preflight tests passed."
