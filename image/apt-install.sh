#!/usr/bin/env bash
# Installs Ubuntu packages, or .deb files and what they depend on, from the Ubuntu snapshot pinned
# in base-image.json, which /etc/apt/apt.conf.d/50ampul-snapshot names.
#
# apt 3.2 only warns when the snapshot server can't be reached, and then finds no packages, so
# --error-on=any turns that into a failure. The packages then come from the live archive instead.
# apt only finds those while the snapshot setting is off, so it stays off until the install is done.
set -euo pipefail

snapshot_config=/etc/apt/apt.conf.d/50ampul-snapshot
set_aside=/tmp/50ampul-snapshot

finish() {
  if [ -f "$set_aside" ]; then mv "$set_aside" "$snapshot_config"; fi
  rm -rf /var/lib/apt/lists/*
}
trap finish EXIT

if ! apt-get update --error-on=any && [ -f "$snapshot_config" ]; then
  eval "$(apt-config shell snapshot APT::Snapshot)"
  echo "ampul warning: Could not read Ubuntu snapshot ${snapshot:-?}, so the latest packages were installed from the live archive instead." >&2
  mv "$snapshot_config" "$set_aside"
  rm -rf /var/lib/apt/lists/*
  apt-get update
fi
apt-get install -y --no-install-recommends "$@"
