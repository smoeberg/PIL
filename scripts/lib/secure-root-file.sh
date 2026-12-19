#!/usr/bin/env bash
# Secure a systemd EnvironmentFile or credential config before a root service reads it.
pil_secure_root_file() {
  local path="$1"
  local parent owner mode parent_owner parent_mode

  if [[ -L "$path" || ! -f "$path" ]]; then
    echo "Refusing unsafe secret/config path (must be a regular, non-symlink file): $path" >&2
    return 1
  fi

  parent="$(dirname -- "$path")"
  if [[ -L "$parent" || ! -d "$parent" ]]; then
    echo "Refusing unsafe secret/config directory: $parent" >&2
    return 1
  fi

  parent_owner="$(stat -c '%u' -- "$parent")"
  parent_mode="$(stat -c '%a' -- "$parent")"
  if [[ "$parent_owner" != "0" ]] || (( (8#$parent_mode & 022) != 0 )); then
    echo "Secret/config directory must be root-owned and not group/world-writable: $parent" >&2
    return 1
  fi

  chown root:root -- "$path"
  chmod 600 -- "$path"
  owner="$(stat -c '%u' -- "$path")"
  mode="$(stat -c '%a' -- "$path")"
  if [[ "$owner" != "0" ]] || (( (8#$mode & 077) != 0 )); then
    echo "Could not enforce root ownership and private permissions on: $path" >&2
    return 1
  fi
}
