#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

check_stack=0
for arg in "$@"; do
  case "$arg" in
    --check-stack) check_stack=1 ;;
    *) echo "Unknown option: $arg" >&2; echo "Usage: $0 [--check-stack]" >&2; exit 2 ;;
  esac
done

errors=0
checks=0
pass() { printf 'PASS  %s\n' "$1"; checks=$((checks + 1)); }
fail() { printf 'FAIL  %s\n' "$1" >&2; errors=$((errors + 1)); }
info() { printf 'INFO  %s\n' "$1"; }

echo "PIL Ubuntu pilot preflight (read-only)"
echo "Repository: $ROOT_DIR"
echo

if [[ -r /etc/os-release ]]; then
  # shellcheck disable=SC1091
  source /etc/os-release
  if [[ "${ID:-}" == ubuntu && ( "${VERSION_ID:-}" == "22.04" || "${VERSION_ID:-}" == "24.04" ) ]]; then
    pass "Supported Ubuntu release: $VERSION_ID"
  else
    fail "Unsupported OS: ${PRETTY_NAME:-unknown}; supported: Ubuntu 22.04/24.04 LTS"
  fi
else
  fail "Cannot read /etc/os-release"
fi

if command -v dpkg >/dev/null 2>&1 && [[ "$(dpkg --print-architecture)" == amd64 ]]; then
  pass "Supported architecture: amd64"
else
  fail "Unsupported or unknown architecture; initial support is amd64"
fi

for command_name in docker openssl curl; do
  if command -v "$command_name" >/dev/null 2>&1; then
    pass "Required command available: $command_name"
  else
    fail "Required command missing: $command_name"
  fi
done

if [[ -L "$ROOT_DIR/.env" ]]; then
  fail ".env must be a regular file, not a symlink"
elif [[ ! -f "$ROOT_DIR/.env" ]]; then
  fail ".env is missing; create and configure it before preflight"
else
  pass ".env exists"
  owner="$(stat -c '%u:%g' "$ROOT_DIR/.env" 2>/dev/null || true)"
  if [[ "$owner" == "0:0" ]]; then
    pass ".env is owned by root:root"
  else
    fail ".env must be owned by root:root (actual owner: ${owner:-unknown})"
  fi

  mode="$(stat -c '%a' "$ROOT_DIR/.env" 2>/dev/null || true)"
  if [[ -n "$mode" ]] && (( (8#$mode & 077) == 0 )); then
    pass ".env permissions are private (mode $mode)"
  else
    fail ".env must not be readable or writable by group/others (expected mode 600 or stricter)"
  fi

  required_secrets=(
    POSTGRES_PASSWORD
    JWT_SECRET
    MUSE_BRIDGE_API_KEY
    PIL_RUNTIME_API_KEY
    SMTP_CREDENTIALS_ENCRYPTION_KEY
    ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY
  )
  for key in "${required_secrets[@]}"; do
    value="$(sed -n "s/^${key}=//p" "$ROOT_DIR/.env" | head -n 1)"
    value="${value%\"}"
    value="${value#\"}"
    if [[ -z "$value" || "$value" == *GENERER_* ]]; then
      fail "$key is missing, empty, or still an example placeholder"
    else
      pass "$key is configured"
    fi
  done
fi

if command -v docker >/dev/null 2>&1; then
  if docker info >/dev/null 2>&1; then
    pass "Docker daemon is reachable"
  else
    fail "Docker daemon is not reachable for the current user"
  fi

  if docker compose version >/dev/null 2>&1; then
    pass "Docker Compose plugin is available"
  else
    fail "Docker Compose plugin is unavailable"
  fi

  if [[ -f "$ROOT_DIR/.env" && ! -L "$ROOT_DIR/.env" ]] && docker compose config --quiet; then
    pass "Docker Compose configuration validates"
  else
    fail "Docker Compose configuration is invalid (or .env is missing/unsafe)"
  fi

  if (( check_stack == 1 )); then
    services=(
      postgres api web worker muse-runtime pm2s-runtime
      retention-worker invitation-mailer organization-invitation-mailer
    )
    for service in "${services[@]}"; do
      container_id="$(docker compose ps -q "$service" | head -n 1)"
      if [[ -z "$container_id" ]]; then
        fail "Compose service has no container: $service"
        continue
      fi
      state="$(docker inspect --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}no-healthcheck{{end}}' "$container_id" 2>/dev/null)" || {
        fail "Cannot inspect Compose service: $service"
        continue
      }
      if [[ "$state" == "running healthy" ]]; then
        pass "Compose service is running and healthy: $service"
      else
        fail "Compose service is not healthy: $service ($state)"
      fi
    done
  fi
fi

if command -v free >/dev/null 2>&1; then
  info "Host memory: $(free -h | awk '/^Mem:/ {print $2 " total, " $7 " available"}')"
fi
if command -v df >/dev/null 2>&1; then
  info "Repository filesystem: $(df -h "$ROOT_DIR" | awk 'NR==2 {print $4 " available on " $6}')"
fi

echo
if (( errors > 0 )); then
  printf 'PREFLIGHT FAILED: %d check(s) failed; %d passed. No services were started or changed.\n' "$errors" "$checks" >&2
  exit 1
fi

printf 'PREFLIGHT PASSED: %d checks passed. This is not a production or GDPR approval.\n' "$checks"
echo "No containers, volumes, firewall rules, systemd units, or external services were changed."
