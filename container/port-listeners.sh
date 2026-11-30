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
set -u

own_only=${AMPUL_OWN_SOCKETS_ONLY:-}

owned_socket_inodes() {
  [ -n "$own_only" ] || return 0
  printf ' %s' "$(ls -l /proc/[0-9]*/fd/ 2>/dev/null | sed -n 's/.*socket:\[\([0-9]*\)\]$/\1/p' | sort -u | tr '\n' ' ')"
}

sockets() {
  awk -v state="$1" -v owned="$2" -v own_only="$own_only" '
    $4 == state && (state != "07" || $3 ~ /^0+:0000$/) &&
      (own_only == "" || index(owned, " " $10 " ") > 0) { print $2 }' | sort -u | tr '\n' ' '
}

previous=
while :; do
  owned=$(owned_socket_inodes)
  tcp=$(cat /proc/net/tcp /proc/net/tcp6 2>/dev/null | sockets 0A "$owned")
  udp=$(cat /proc/net/udp /proc/net/udp6 2>/dev/null | sockets 07 "$owned")
  current="$tcp udp $udp"
  if [ "$current" != "$previous" ]; then
    echo "listening $current" || exit 0
    previous=$current
  fi
  read -r -t 1 _
  [ $? -gt 128 ] || exit 0
done
