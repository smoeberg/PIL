#!/usr/bin/env bash
# Protect the Compose .env file before a root-run installer or Docker CLI reads it.
pil_validate_root_env_parent() {
  local path="$1"
  local parent parent_owner parent_mode trusted_owner
  parent="$(dirname -- "$path")"

  if [[ -L "$parent" || ! -d "$parent" ]]; then
    echo "Refusing unsafe .env parent directory: $parent" >&2
    return 1
  fi

  parent_owner="$(stat -c '%u' -- "$parent")"
  trusted_owner="${SUDO_UID:-0}"
  if [[ "$parent_owner" != "0" && "$parent_owner" != "$trusted_owner" ]]; then
    echo ".env parent directory must be owned by root or the invoking sudo user: $parent" >&2
    return 1
  fi

  parent_mode="$(stat -c '%a' -- "$parent")"
  if (( (8#$parent_mode & 022) != 0 )); then
    echo ".env parent directory must not be group/world-writable: $parent" >&2
    return 1
  fi
}

pil_create_root_env_file() {
  local path="$1"
  local example="$2"
  local example_owner example_mode trusted_owner

  if [[ -L "$path" || -e "$path" ]]; then
    echo "Refusing to create .env over an existing path: $path" >&2
    return 1
  fi
  [[ -f "$example" && ! -L "$example" ]] || {
    echo "Missing regular .env.example file: $example" >&2
    return 1
  }
  pil_validate_root_env_parent "$path" || return 1
  example_owner="$(stat -c '%u' -- "$example")"
  example_mode="$(stat -c '%a' -- "$example")"
  trusted_owner="${SUDO_UID:-0}"
  if [[ "$example_owner" != "0" && "$example_owner" != "$trusted_owner" ]] || (( (8#$example_mode & 022) != 0 )); then
    echo ".env.example must be owned by root or the invoking sudo user and not group/world-writable: $example" >&2
    return 1
  fi

  install -o root -g root -m 600 -- "$example" "$path"
  pil_secure_root_env_file "$path"
}

pil_secure_root_env_file() {
  local path="$1"
  local owner mode

  if [[ -L "$path" || ! -f "$path" ]]; then
    echo "Refusing unsafe .env path (must be a regular, non-symlink file): $path" >&2
    return 1
  fi
  pil_validate_root_env_parent "$path" || return 1

  chown root:root -- "$path"
  chmod 600 -- "$path"
  owner="$(stat -c '%u' -- "$path")"
  mode="$(stat -c '%a' -- "$path")"
  if [[ "$owner" != "0" ]] || (( (8#$mode & 077) != 0 )); then
    echo "Could not enforce root ownership and private permissions on: $path" >&2
    return 1
  fi
}
