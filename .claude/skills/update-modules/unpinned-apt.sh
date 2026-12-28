#!/usr/bin/env bash
# Compares every apt package ampul installs without a pinned version with the Ubuntu archive: the version
# in the release, the newest in -updates or -security, and the one installed in this container.
# Usage: unpinned-apt.sh <scratch-dir>     (run from the repository root)
set -uo pipefail
work=$1/apt
repo=$(git rev-parse --show-toplevel)
mkdir -p "$work"
arch=$(dpkg --print-architecture)
mirror=$([ "$arch" = amd64 ] && echo http://archive.ubuntu.com/ubuntu || echo http://ports.ubuntu.com/ubuntu-ports)
codename=$(. /etc/os-release && echo "$VERSION_CODENAME")

for pocket in "$codename" "$codename-updates" "$codename-security"; do
  for component in main universe; do
    index="$work/$pocket-$component.gz"
    gzip -t "$index" 2>/dev/null && continue
    curl -sfL --retry 3 --max-time 600 "$mirror/dists/$pocket/$component/binary-$arch/Packages.gz" -o "$index" &&
      gzip -t "$index" || echo "Could not read $pocket/$component" >&2
  done
done
for index in "$work"/*.gz; do
  pocket=$(basename "$index" .gz)
  zcat "$index" | awk -v source="$pocket" '/^Package:/ { name = $2 } /^Version:/ { print name, $2, source }'
done >"$work/versions.txt"

# The base image's packages, and every module's packages.
base=$(sed -n '/apt-install.sh \\$/,/^$/p' "$repo/image/base.Containerfile" |
  grep -v 'apt-install' | tr -d '\\' | xargs)
base="ca-certificates $base"
modules=$(jq -r '[(.packages // [])[], ((.versions // [])[] | (.packages // [])[])] | .[]' "$repo"/modules/*/module.json | xargs)

printf '%-24s %-30s %-30s %-30s %s\n' PACKAGE RELEASE NEWEST HERE ''
for package in $(echo "$base $modules" | tr ' ' '\n' | awk '!seen[$0]++'); do
  release=$(awk -v p="$package" -v r="$codename" '$1 == p && ($3 == r "-main" || $3 == r "-universe") { print $2; exit }' "$work/versions.txt")
  newest=$release source=''
  while read -r version from; do
    if [ -z "$newest" ] || dpkg --compare-versions "$version" gt "$newest"; then newest=$version source=$from; fi
  done < <(awk -v p="$package" '$1 == p && $3 ~ /updates|security/ { print $2, $3 }' "$work/versions.txt")
  here=$(dpkg-query -W -f='${Version}' "$package" 2>/dev/null || echo -)
  flag=''
  [ -n "$source" ] && flag="BUMPED ($source)"
  printf '%-24s %-30s %-30s %-30s %s\n' "$package" "${release:-?}" "${newest:-?}" "${here:--}" "$flag"
done
