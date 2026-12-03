ENGINE_SOCKET=/run/podman/podman.sock
ENGINE_LOG="$LOG_DIR/container-engine.log"
ENGINE_ATTEMPTS=3
ENGINE_READY_SECONDS=15

delegate_cgroup_controllers() {
  [ -f /sys/fs/cgroup/cgroup.controllers ] || return 0
  sudo sh -c '
    mkdir -p /sys/fs/cgroup/init
    xargs -rn1 </sys/fs/cgroup/cgroup.procs >/sys/fs/cgroup/init/cgroup.procs 2>/dev/null
    sed -e "s/ / +/g" -e "s/^/+/" </sys/fs/cgroup/cgroup.controllers >/sys/fs/cgroup/cgroup.subtree_control
  ' || true
}

engine_responds() {
  [ -S "$ENGINE_SOCKET" ] || return 1
  timeout 5 sudo podman --remote --url "unix://$ENGINE_SOCKET" version >/dev/null 2>&1
}

stop_engine() {
  sudo pkill -f "podman system service" >/dev/null 2>&1 || true
  for _ in $(seq 20); do
    pgrep -f "podman system service" >/dev/null 2>&1 || return 0
    sleep 0.1
  done
  sudo pkill -9 -f "podman system service" >/dev/null 2>&1 || true
}

# Podman keeps runtime state under /run, which outlives a container restart,
# and refuses to start when the machine's boot ID has changed since. The state
# is only a cache of the current boot, so removing it is always safe: images
# and containers live in /var/lib/containers.
clear_stale_engine_state() {
  sudo rm -rf /run/containers/storage /run/libpod "$ENGINE_SOCKET"
  sudo mkdir -p "$(dirname "$ENGINE_SOCKET")"
}

# Whether a process still runs. kill -0 cannot tell: sudo runs with root's real user ID for a
# moment as it starts, and kill -0 then fails with "Operation not permitted" although sudo and
# the service are fine. ps needs no permission, and a process that ended is a zombie until it
# is reaped.
is_running() {
  local state
  state=$(ps -o stat= -p "$1" 2>/dev/null) || return 1
  [ "${state#Z}" = "$state" ]
}

# Succeeds when the service answers requests; fails when it exits or never answers.
start_engine() {
  local engine_pid
  sudo podman system service --time=0 "unix://$ENGINE_SOCKET" >>"$ENGINE_LOG" 2>&1 &
  engine_pid=$!
  for _ in $(seq $((ENGINE_READY_SECONDS * 10))); do
    if [ -S "$ENGINE_SOCKET" ]; then
      sudo chgrp "$(id -g)" "$ENGINE_SOCKET" && sudo chmod 660 "$ENGINE_SOCKET"
      engine_responds && return 0
    fi
    is_running "$engine_pid" || return 1
    sleep 0.1
  done
  return 1
}

run_container_engine() {
  local attempt
  if engine_responds; then
    return 0
  fi
  for attempt in $(seq "$ENGINE_ATTEMPTS"); do
    echo "$(date '+%F %T') Starting the container engine (attempt $attempt of $ENGINE_ATTEMPTS)" >>"$ENGINE_LOG"
    stop_engine
    clear_stale_engine_state
    delegate_cgroup_controllers
    start_engine && return 0
    sleep "$attempt"
  done
  stop_engine
  echo "$(date '+%F %T') The container engine did not start. See $ENGINE_LOG" >>"$ENGINE_LOG"
  return 1
}

# Podman runs health checks on systemd timers, and this container has no systemd, so without
# this a container with a health check stays "starting" for ever, and tools that wait for it,
# such as Testcontainers and docker compose's depends_on, wait in vain. This loop runs them:
# every second while a container starts, then at the container's own interval.
inner_engine() {
  podman --remote --url "unix://$ENGINE_SOCKET" "$@" 2>/dev/null
}

run_health_check_when_due() {
  local id=$1 interval=$2
  [ "${next_health_check[$id]:-0}" -le "$now" ] || return 0
  next_health_check[$id]=$((now + interval))
  timeout 60 podman --remote --url "unix://$ENGINE_SOCKET" healthcheck run "$id" >/dev/null 2>&1 &
}

run_health_checks() {
  local id interval now
  declare -gA next_health_check=()
  while sleep 1; do
    now=$(date +%s)
    for id in $(inner_engine ps --quiet --filter health=starting); do
      run_health_check_when_due "$id" 1
    done
    for id in $(inner_engine ps --quiet --filter health=healthy) $(inner_engine ps --quiet --filter health=unhealthy); do
      interval=$(inner_engine inspect --format '{{printf "%.0f" .Config.Healthcheck.Interval.Seconds}}' "$id")
      [ "${interval:-0}" -ge 1 ] 2>/dev/null || interval=30
      run_health_check_when_due "$id" "$interval"
    done
  done
}

run_container_engine && { run_health_checks >>"$ENGINE_LOG" 2>&1 & }
