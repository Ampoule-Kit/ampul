#!/usr/bin/env bash
# Installs Ubuntu packages, or .deb files and what they depend on, from the Ubuntu snapshot pinned
# in base-image.json, which /etc/apt/apt.conf.d/50ampul-snapshot names.
#
# The package lists (about 30 MB) and the .deb files stay in the download cache of the image build.
# A snapshot never changes, so its lists are downloaded once, however many tools and projects use
# them, and moving the snapshot on only downloads the packages that changed.
#
# With APT::Snapshot set, apt downloads the lists of the live archive too, so here the setting is
# off and the sources name the snapshot themselves. When the snapshot can't be read, the packages
# come from the live archive instead. apt only warns about that, so --error-on=any makes it fail.
set -euo pipefail

snapshot_config=/etc/apt/apt.conf.d/50ampul-snapshot
ubuntu_sources=/etc/apt/sources.list.d/ubuntu.sources
cache=/var/cache/ampul/apt

pinned_snapshot() {
  [ -f "$snapshot_config" ] || return 0
  local snapshot
  eval "$(apt-config shell snapshot APT::Snapshot)"
  echo "${snapshot:-}"
}

# The lists, the sources they come from and apt's index of them, in a folder for each archive.
choose_archive() {
  archive=$cache/lists-$1
  apt_options=(
    -o APT::Snapshot=
    -o "Dir::Etc::SourceParts=$archive/sources"
    -o "Dir::State::lists=$archive/lists"
    -o "Dir::Cache::srcpkgcache=$archive/srcpkgcache.bin"
    -o "Dir::Cache::archives=$cache/archives"
    -o APT::Keep-Downloaded-Packages=true
  )
}

write_sources() {
  if [ "$1" = live ]; then
    cat "$ubuntu_sources"
  else
    sed "s#^URIs:.*#URIs: https://snapshot.ubuntu.com/ubuntu/$1/#" "$ubuntu_sources"
  fi >"$archive/sources/ubuntu.sources"
}

download_lists() {
  rm -rf "$archive"
  mkdir -p "$archive/sources" "$archive/lists/partial"
  write_sources "$1"
  apt-get "${apt_options[@]}" update --error-on=any || return 1
  touch "$archive/.complete"
  find "$cache" -mindepth 1 -maxdepth 1 -name 'lists-*' ! -path "$archive" -exec rm -rf {} +
  # Drops the .deb files of versions the new lists no longer have.
  apt-get "${apt_options[@]}" autoclean >/dev/null || true
}

prepare_lists() {
  local snapshot
  snapshot=$(pinned_snapshot)
  if [ -n "$snapshot" ]; then
    choose_archive "$snapshot"
    if [ -f "$archive/.complete" ]; then return 0; fi
    if download_lists "$snapshot"; then return 0; fi
    echo "ampul warning: Could not read Ubuntu snapshot $snapshot, so the latest packages were installed from the live archive instead." >&2
  fi
  choose_archive live
  download_lists live
}

mkdir -p "$cache/archives/partial"
# Another project's build may use the cache at the same time, and apt gives up on a locked folder.
exec 9>"$cache/lock"
flock 9
prepare_lists
apt-get "${apt_options[@]}" install -y --no-install-recommends "$@" 9>&-
