#!/usr/bin/env bash
# Reports the sockets listening in the container, once at the start and again whenever they
# change: TCP sockets in the LISTEN state from /proc/net/tcp and /proc/net/tcp6, then, after
# the word udp, UDP sockets bound to a port and not connected to any peer, from /proc/net/udp
# and /proc/net/udp6. Each is a hex address:port entry. ampul on the host reads the reports to
# forward each port. It runs until its input closes, which happens when the ampul process that
# started it ends.
#
# A container that shares the network of its machine sees every socket of the machine. With
# AMPUL_OWN_SOCKETS_ONLY set, the report keeps only sockets that a process in the container
# holds open, which needs the script to run as root in the container.
set -uf

own_only=${AMPUL_OWN_SOCKETS_ONLY:-}
listening_state=0A
unconnected_state=07

# Runs every second in every container, so it starts no other program while nothing changes.
# Fills `entries` with "address inode" for each socket in this state.
read_sockets() {
  local state=$1 protocol=$2 family lines line fields
  entries=()
  for family in "" 6; do
    lines=()
    { mapfile -t lines <"/proc/net/$protocol$family"; } 2>/dev/null
    for line in "${lines[@]}"; do
      [[ $line == *" $state "* ]] || continue
      # shellcheck disable=SC2206 # split into the columns of /proc/net; set -f stops globbing
      fields=($line)
      [ "${fields[3]}" = "$state" ] || continue
      [ "$state" != "$unconnected_state" ] || [[ ${fields[2]} =~ ^0+:0000$ ]] || continue
      entries+=("${fields[1]} ${fields[9]}")
    done
  done
}

owned_socket_inodes() {
  set +f
  ls -l /proc/[0-9]*/fd/ 2>/dev/null | sed -n 's/.*socket:\[\([0-9]*\)\]$/\1/p' | sort -u | tr '\n' ' '
}

# Prints the addresses of the entries in $2 and on, sorted, leaving out those whose inode is not
# in $1 when only owned sockets count.
addresses() {
  local owned=$1 entry
  shift
  for entry in "$@"; do
    [ -z "$own_only" ] || [[ " $owned" == *" ${entry#* } "* ]] || continue
    echo "${entry%% *}"
  done | sort -u | tr '\n' ' '
}

seen=
previous=
while :; do
  read_sockets "$listening_state" tcp
  tcp=("${entries[@]}")
  read_sockets "$unconnected_state" udp
  udp=("${entries[@]}")
  if [ "${tcp[*]} udp ${udp[*]}" != "$seen" ]; then
    seen="${tcp[*]} udp ${udp[*]}"
    owned=
    [ -z "$own_only" ] || owned=$(owned_socket_inodes)
    current="$(addresses "$owned" "${tcp[@]}") udp $(addresses "$owned" "${udp[@]}")"
    if [ "$current" != "$previous" ]; then
      echo "listening $current" || exit 0
      previous=$current
    fi
  fi
  read -r -t 1 _
  [ $? -gt 128 ] || exit 0
done
