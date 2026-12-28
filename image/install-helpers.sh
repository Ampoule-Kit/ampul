set -euo pipefail

. /opt/ampul/module-downloads.sh

# shellcheck disable=SC2034 # used by the install.sh of modules
ARCH=$(dpkg --print-architecture)
DOWNLOAD_CACHE=/var/cache/ampul

hash_matches() {
  local file=$1 algorithm=$2 expected=$3
  echo "$expected  $file" | "${algorithm}sum" --check --status
}

# Prints the path of the file in the download cache, downloading it first when it is not there. The
# lock makes an install step wait for a file that prefetch-downloads.sh is still downloading.
download_verified() {
  local url=$1 algorithm=$2 expected=$3 lock
  local file="$DOWNLOAD_CACHE/${expected:0:16}-${url##*/}"
  mkdir -p "$DOWNLOAD_CACHE"
  exec {lock}>"$file.lock"
  flock "$lock"
  if [ -f "$file" ] && hash_matches "$file" "$algorithm" "$expected"; then
    touch "$file"
    exec {lock}>&-
    echo "$file"
    return
  fi
  curl -fsSL --retry 3 -o "$file.part" "$url"
  if ! hash_matches "$file.part" "$algorithm" "$expected"; then
    rm -f "$file.part"
    echo "Checksum mismatch for $url" >&2
    exit 1
  fi
  mv "$file.part" "$file"
  exec {lock}>&-
  echo "$file"
}

download_of_module() {
  local module_file=$1 index=$2 url
  url=$(download_url "$module_file" "$index" "$ARCH")
  download_verified "$url" "$(download_checksum_algorithm "$module_file" "$index")" \
    "$(download_checksum "$module_file" "$index" "$ARCH")"
}

# The module.json to install from: the module's own, or the one of the version that was picked.
module_file_for() {
  local module_dir=/opt/ampul/modules/$1 version_id=${2:-} file
  if [ -z "$version_id" ]; then
    echo "$module_dir/module.json"
    return
  fi
  file=$(mktemp --suffix=.json)
  module_version_file "$module_dir/module.json" "$version_id" >"$file"
  echo "$file"
}

fresh_install_dir() {
  rm -rf "$1"
  mkdir -p "$1"
}

move_single_top_level_folder_up() {
  local dir=$1 entries
  entries=$(find "$dir" -mindepth 1 -maxdepth 1)
  if [ "$(echo "$entries" | wc -l)" -eq 1 ] && [ -d "$entries" ]; then
    mv "$entries" "$dir/.extracted"
    find "$dir/.extracted" -mindepth 1 -maxdepth 1 -exec mv {} "$dir/" \;
    rmdir "$dir/.extracted"
  fi
}

extract_archive() {
  local archive=$1 dir=$2
  case "$archive" in
    *.tar.gz | *.tgz) tar -xzf "$archive" -C "$dir" ;;
    *.tar.xz) tar -xJf "$archive" -C "$dir" ;;
    *.zip) unzip -q "$archive" -d "$dir" ;;
  esac
  move_single_top_level_folder_up "$dir"
}

link_into_path() {
  if [ ! -f "$1" ] || [ ! -x "$1" ]; then
    echo "Cannot link $1: it is not an executable file" >&2
    exit 1
  fi
  ln -sf "$1" "/usr/local/bin/${2:-${1##*/}}"
}
