# Playwright knows which packages its browsers need, but installs them with its own apt-get update.
# An apt-get that only writes down what it is asked for takes its place, and apt-install.sh then
# installs those from the pinned snapshot with the package lists the build already has.
recorder=$(mktemp -d)
cat >"$recorder/apt-get" <<EOF
#!/bin/sh
printf '%s\n' "\$@" >>"$recorder/arguments"
EOF
chmod +x "$recorder/apt-get"
PATH=$recorder:$PATH /opt/node/bin/node /opt/playwright-core/cli.js install-deps
packages=$(grep -vxE -e '-.*|install|update' "$recorder/arguments" || true)
rm -rf "$recorder" /opt/playwright-core
if [ -z "$packages" ]; then
  echo "Playwright did not ask for any packages" >&2
  exit 1
fi
/opt/ampul/apt-install.sh $packages
