#!/usr/bin/env bash
# Smoke-tests every download whose checksum changed since HEAD, in this container, for its architecture:
# downloads it, checks the sha256, unpacks it the way the image build does and runs it to print a version.
# Usage: smoke-test.sh <repo> <scratch-dir>
set -uo pipefail
repo=$1 work=$2
skill=$(cd "$(dirname "$0")" && pwd)
arch=$(dpkg --print-architecture)
mkdir -p "$work"

# The image's own extraction, so command paths are checked against what the build really produces.
. <(awk '/^(move_single_top_level_folder_up|extract_archive)\(\)/{p=1} p{print} p&&/^}/{p=0}' \
  "$repo/image/install-helpers.sh")

fetch_verified() { # url sha file
  if [ -f "$3" ] && [ "$(sha256sum "$3" | cut -d' ' -f1)" = "$2" ]; then return 0; fi
  curl -sfL --retry 3 "$1" -o "$3" || { echo "download failed"; return 1; }
  [ "$(sha256sum "$3" | cut -d' ' -f1)" = "$2" ] || { echo "sha256 mismatch"; return 1; }
}

# Maven, Gradle and Kotlin need a JDK: use the java module's pinned 25 when the container has none.
java_home() {
  if [ -n "${JAVA_HOME:-}" ]; then echo "$JAVA_HOME"; return; fi
  if command -v java >/dev/null; then dirname "$(dirname "$(readlink -f "$(command -v java)")")"; return; fi
  local v sha jarch url
  v=$(jq -r '.versions[] | select(.id == "25") | .version' "$repo/modules/java/module.json")
  sha=$(jq -r --arg a "$arch" '.versions[] | select(.id == "25") | .downloads[0].sha256[$a]' "$repo/modules/java/module.json")
  jarch=$(jq -r --arg a "$arch" '.versions[] | select(.id == "25") | .downloads[0].architectures[$a]' "$repo/modules/java/module.json")
  url="https://github.com/adoptium/temurin25-binaries/releases/download/jdk-${v//+/%2B}/OpenJDK25U-jdk_${jarch}_linux_hotspot_${v//+/_}.tar.gz"
  mkdir -p "$work/jdk/x"
  fetch_verified "$url" "$sha" "$work/jdk/jdk.tgz" >/dev/null && [ -x "$work/jdk/x/bin/java" ] ||
    tar -xzf "$work/jdk/jdk.tgz" -C "$work/jdk/x" --strip-components=1
  echo "$work/jdk/x"
}

failures=0
while IFS='|' read -r target url sha filename commands; do
  dir="$work/$(echo "$target" | tr '@:/' '___')"
  mkdir -p "$dir"
  file="$dir/${url##*/}"
  if ! problem=$(fetch_verified "$url" "$sha" "$file"); then
    echo "FAIL $target: $problem"; failures=$((failures + 1)); continue
  fi
  rm -rf "$dir/x"; mkdir -p "$dir/x"
  case "$file" in
    *.tar.gz | *.tgz | *.tar.xz | *.zip) extract_archive "$file" "$dir/x" ;;
    *.deb) dpkg-deb -x "$file" "$dir/x" ;;
    *.gz) gunzip -c "$file" >"$dir/x/${filename:-${url##*/}}"; chmod +x "$dir/x/${filename:-${url##*/}}" ;;
    *) cp "$file" "$dir/x/${filename:-${url##*/}}"; chmod +x "$dir/x/${filename:-${url##*/}}" ;;
  esac

  # How to ask each tool its version. Modules that only put a folder on PATH name their main tool here.
  args=(--version)
  vars=()
  case "$target" in
    go@*) commands=bin/go; args=(version) ;;
    node@*) commands=bin/node ;;
    dotnet@*) commands=dotnet; vars=(DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=1 DOTNET_CLI_TELEMETRY_OPTOUT=1) ;;
    maven) commands=bin/mvn; vars=(JAVA_HOME="$(java_home)") ;;
    gradle) commands=bin/gradle; args=(--version --no-daemon); vars=(JAVA_HOME="$(java_home)" GRADLE_USER_HOME="$work/gradle-home") ;;
    kotlin) commands=bin/kotlinc; args=(-version); vars=(JAVA_HOME="$(java_home)") ;;
    aws-cli) commands=dist/aws ;;
    helm@*) args=(version --short) ;;
    kubectl@*) args=(version --client) ;;
    terraform@*) args=(version) ;;
    k3d) args=(version) ;;
  esac

  if [ -z "$commands" ]; then
    case "$file" in
      *.deb) echo "OK   $target: sha256 ok, package version $(dpkg-deb -f "$file" Version)" ;;
      *) echo "OK   $target: sha256 ok, unpacked ($(ls "$dir/x" | head -5 | xargs))" ;;
    esac
    continue
  fi
  IFS=, read -ra list <<<"$commands"
  for command in "${list[@]}"; do
    if [ ! -e "$dir/x/$command" ]; then
      echo "FAIL $target: $command is not in the download"; failures=$((failures + 1)); continue
    fi
    output=$(cd "$dir" && env "${vars[@]}" timeout 120 "$dir/x/$command" "${args[@]}" 2>&1)
    # The first line that shows a version, or just the versions in it when the line is long.
    line=$(grep -m1 -E '[0-9]+\.[0-9]+' <<<"$output")
    [ "${#line}" -gt 100 ] && line=$(grep -oE '[^ ,]*[0-9]+\.[0-9]+[^ ,]*' <<<"$line" | head -3 | xargs)
    if [ -z "$line" ]; then
      echo "FAIL $target: $command printed no version: $(head -1 <<<"$output")"; failures=$((failures + 1))
    else
      echo "OK   $target: $command -> $line"
    fi
  done
done < <(node "$skill/changed-downloads.mjs" "$repo" "$arch")

echo "Tested on $arch. $failures failed. Read each OK line: it should show the new version."
[ "$failures" -eq 0 ]
