#!/usr/bin/env bash
# Fills the download cache with the files of every tool a project uses, several at a time, while
# the install steps run in their own build stage. It only saves time: what it could not download,
# the install step of that tool downloads itself, and reports.
# Usage: prefetch-downloads.sh <module>[@<version>]...
. /opt/ampul/install-helpers.sh
set +e

most_at_once=6
days_kept=30

prefetch_module() {
  local id=${1%%@*} version_id='' module_file index
  case "$1" in *@*) version_id=${1#*@} ;; esac
  module_file=$(module_file_for "$id" "$version_id") || return
  for ((index = 0; index < $(download_count "$module_file"); index++)); do
    while [ "$(jobs -rp | wc -l)" -ge "$most_at_once" ]; do wait -n; done
    (set -e; download_of_module "$module_file" "$index" >/dev/null) &
  done
}

# Every use of a file renews its time, so these are the downloads of versions no build asks for.
remove_old_downloads() {
  find "$DOWNLOAD_CACHE" -maxdepth 1 -type f -mtime "+$days_kept" -delete 2>/dev/null
}

remove_old_downloads
for module in "$@"; do prefetch_module "$module"; done
wait
touch /opt/ampul/downloads-prefetched
