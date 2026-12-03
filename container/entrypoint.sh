#!/usr/bin/env bash
set -u

LOG_DIR=/tmp/ampul
MODULES_DIR=/opt/ampul/modules
INSTALLED_MODULES=/opt/ampul/installed-modules

# With Apple's container, the container uses the SSH agent of the Mac (container run --ssh).
start_ssh_agent() {
  [ -n "${AMPUL_HOST_SSH_AGENT:-}" ] && [ -S "$SSH_AUTH_SOCK" ] && return 0
  rm -f "$SSH_AUTH_SOCK"
  ssh-agent -a "$SSH_AUTH_SOCK" >/dev/null
}

# A new volume can come up owned by root, as Apple's container formats each one as a fresh
# disk. The cache in the home folder must belong to the user.
own_cache_folder() {
  [ -d "$HOME/.cache" ] && [ ! -O "$HOME/.cache" ] || return 0
  sudo chown "$(id -u):$(id -g)" "$HOME/.cache"
}

run_module_start_scripts() {
  local module script
  [ -f "$INSTALLED_MODULES" ] || return 0
  while read -r module; do
    script=$MODULES_DIR/$module/start.sh
    [ -f "$script" ] || continue
    (. "$script") || echo "The start script of $module failed" >>"$LOG_DIR/modules.log"
  done <"$INSTALLED_MODULES"
}

start_port_tunnel() {
  [ -n "${AMPUL_TUNNEL_PORT:-}" ] || return 0
  socat "TCP-LISTEN:$AMPUL_TUNNEL_PORT,fork,reuseaddr" EXEC:/opt/ampul/port-tunnel.sh,nofork >>"$LOG_DIR/port-forwards.log" 2>&1 &
}

mkdir -p "$LOG_DIR"
own_cache_folder
start_ssh_agent
run_module_start_scripts
start_port_tunnel

exec sleep infinity
