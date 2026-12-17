#!/usr/bin/env bash
# Runs as root for each SSH connection: `ssh ampul-<project>` pipes through the container engine's
# exec into sshd on its stdin and stdout, so no port is opened. The session gets the container's
# environment (tool paths, time zone, SSH agent) through pam_env, as sshd starts sessions afresh.
set -euo pipefail

skipped='^(HOME|USER|LOGNAME|SHELL|PWD|OLDPWD|SHLVL|HOSTNAME|TERM|DEBIAN_FRONTEND|_)$'
environment_file=/etc/environment

write_environment() {
  local name value
  for name in $(compgen -e); do
    [[ $name =~ $skipped ]] && continue
    value=${!name}
    [[ $value == *$'\n'* || $value == *'"'* ]] && continue
    printf '%s="%s"\n' "$name" "$value"
  done
}

write_environment >"$environment_file.$$"
mv "$environment_file.$$" "$environment_file"
mkdir -p /run/sshd
exec /usr/sbin/sshd -i
