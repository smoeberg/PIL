#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

fail() {
  echo "ERROR: $*" >&2
  exit 1
}

if [[ "$(id -u)" -ne 0 ]]; then
  fail "Run with sudo: sudo bash scripts/install-ubuntu.sh"
fi

if [[ ! -f /etc/os-release ]]; then
  fail "Cannot identify the operating system."
fi
# shellcheck disable=SC1091
source /etc/os-release
[[ "${ID:-}" == "ubuntu" ]] || fail "Only Ubuntu Server is supported by this installer."
case "${VERSION_ID:-}" in
  22.04|24.04) ;;
  *) fail "Supported releases are Ubuntu Server 22.04 LTS and 24.04 LTS; found ${VERSION_ID:-unknown}." ;;
esac

architecture="$(dpkg --print-architecture)"
[[ "$architecture" == "amd64" ]] || fail "This initial installer supports amd64 only; found $architecture."

command -v apt-get >/dev/null 2>&1 || fail "apt-get is required."
export DEBIAN_FRONTEND=noninteractive

echo "Installing Docker Engine and the Compose plugin from Docker's official Ubuntu repository."
apt-get update
apt-get install -y ca-certificates curl openssl
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$architecture signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
docker compose version

# .env is consumed by root-run Docker Compose commands. Reject symlinks and
# unsafe parent directories before touching it, then enforce root:root/0600.
# shellcheck source=scripts/lib/secure-root-env.sh
source "$ROOT_DIR/scripts/lib/secure-root-env.sh"
if [[ -L .env ]]; then
  fail ".env must be a regular file, not a symlink."
fi

if [[ ! -e .env ]]; then
  pil_create_root_env_file "$ROOT_DIR/.env" "$ROOT_DIR/.env.example"
  postgres_password="$(openssl rand -hex 32)"
  jwt_secret="$(openssl rand -hex 32)"
  muse_bridge_key="$(openssl rand -hex 32)"
  runtime_key="$(openssl rand -hex 32)"
  smtp_encryption_key="$(openssl rand -base64 32)"
  invitation_encryption_key="$(openssl rand -base64 32)"
  sed -i \
    -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$postgres_password|" \
    -e "s|^JWT_SECRET=.*|JWT_SECRET=$jwt_secret|" \
    -e "s|^MUSE_BRIDGE_API_KEY=.*|MUSE_BRIDGE_API_KEY=$muse_bridge_key|" \
    -e "s|^PIL_RUNTIME_API_KEY=.*|PIL_RUNTIME_API_KEY=$runtime_key|" \
    -e "s|^SMTP_CREDENTIALS_ENCRYPTION_KEY=.*|SMTP_CREDENTIALS_ENCRYPTION_KEY=$smtp_encryption_key|" \
    -e "s|^ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY=.*|ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY=$invitation_encryption_key|" \
    .env
  unset postgres_password jwt_secret muse_bridge_key runtime_key smtp_encryption_key invitation_encryption_key
  echo "Created .env with unique random secrets (root:root, mode 600)."
else
  pil_secure_root_env_file "$ROOT_DIR/.env"
  echo "Keeping the existing .env; ownership and permissions secured, configuration and secrets preserved."
fi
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
  grep -qE "^${key}=GENERER_" .env && fail "$key still contains the example placeholder; set a unique secret in .env."
done

docker compose config --quiet
echo "Building and starting the complete PIL stack. First build can take considerable time."
docker compose up -d --build

echo
echo "PIL containers have been started. Current service status:"
docker compose ps

invoking_user="${SUDO_USER:-}"
if [[ -n "$invoking_user" && "$invoking_user" != "root" ]]; then
  if [[ "${PIL_ADD_SUDO_USER_TO_DOCKER_GROUP:-false}" == "true" ]]; then
    usermod -aG docker "$invoking_user"
    echo
    echo "Added $invoking_user to the docker group."
    echo "WARNING: Docker group membership grants root-equivalent access to this server."
    echo "Log out and back in before running Docker without sudo."
  else
    echo
    echo "Did not add $invoking_user to the docker group."
    echo "Use 'sudo docker compose ...' for Docker commands."
    echo "Docker group membership grants root-equivalent access."
    echo "To opt in during installation, run: sudo env PIL_ADD_SUDO_USER_TO_DOCKER_GROUP=true bash scripts/install-ubuntu.sh"
  fi
fi

echo
echo "Next: configure HTTPS/reverse proxy and mail delivery, then run:"
echo "  sudo bash scripts/verify-compose-stack.sh"
echo "  sudo bash scripts/backup-compose.sh /var/backups/pil"
echo "Do not expose PostgreSQL or the API directly to the internet."
