#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

fail() {
  echo "ERROR: $*" >&2
  exit 1
}

if [[ "$(id -u)" -ne 0 ]]; then
  fail "Run with sudo: sudo bash scripts/install-demo.sh"
fi
command -v docker >/dev/null 2>&1 || fail "Docker is missing. Run scripts/install-ubuntu.sh first."
docker compose version >/dev/null 2>&1 || fail "Docker Compose plugin is missing."
[[ -f .env && ! -L .env ]] || fail "A regular .env file is required. Run scripts/install-ubuntu.sh first."
[[ -f docker-compose.yml && -f docker-compose.demo.yml ]] || fail "Compose files are missing."

# Keep the same root-only secret handling as the Ubuntu installer.
# shellcheck source=scripts/lib/secure-root-env.sh
source "$ROOT_DIR/scripts/lib/secure-root-env.sh"
pil_secure_root_env_file "$ROOT_DIR/.env"

required_secrets=(
  POSTGRES_PASSWORD
  JWT_SECRET
  MUSE_BRIDGE_API_KEY
  PIL_RUNTIME_API_KEY
  SMTP_CREDENTIALS_ENCRYPTION_KEY
  ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY
)
for key in "${required_secrets[@]}"; do
  grep -qE "^${key}=.+" .env || fail "$key is missing or empty in .env."
  grep -qE "^${key}=GENERER_" .env && fail "$key still contains the example placeholder; run the Ubuntu installer or configure a unique secret."
done

# The overlay hard-binds all published demo ports to loopback and enables
# dev-login only in this explicitly selected, local-only Compose configuration.
export COMPOSE_FILE="$ROOT_DIR/docker-compose.yml:$ROOT_DIR/docker-compose.demo.yml"
docker compose config --quiet
docker compose config --format json | python3 -c '
import json, sys
config = json.load(sys.stdin)
for service in ("postgres", "api", "web"):
    ports = config["services"][service].get("ports", [])
    if not ports or any(port.get("host_ip") != "127.0.0.1" for port in ports):
        raise SystemExit(f"{service} must publish every port on 127.0.0.1 only")
api_env = config["services"]["api"].get("environment", {})
if api_env.get("NODE_ENV") != "development" or api_env.get("DEV_LOGIN_ENABLED") != "true":
    raise SystemExit("Demo API must explicitly use development-mode dev-login")
print("Compose safety check passed: published ports are loopback-only.")
'

echo "Building and starting the isolated, loopback-only PIL demo stack."
docker compose up -d --build --wait --wait-timeout 900

echo "Creating the dedicated demo records after API migrations have completed."
docker compose run --rm demo-seed

echo "Verifying all nine services and their internal runtime connectivity."
bash scripts/verify-compose-stack.sh

echo
echo "PIL local demo is ready:"
echo "  Web:    http://localhost:${WEB_HOST_PORT:-3000}/login"
echo "  API:    http://localhost:${API_HOST_PORT:-4000}/health"
echo "  Teacher demo: demo.laerer@example.test"
echo "  Student demo: demo.elev@example.test"
echo
echo "Use the Demo · Lærer / Demo · Elev shortcuts on the login page."
echo "WARNING: This is a local demo only. Dev-login is enabled and all published ports are loopback-bound."
echo "Do not expose this stack to a network or use it for real student/customer data."
