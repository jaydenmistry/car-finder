#!/bin/sh
# Run as your own user on a Linux host with a systemd user manager.
set -eu
cd "$(dirname "$0")"
dir="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
unit="$dir/car-finder.service"
mkdir -p "$dir"
if [ -e "$unit" ] && ! grep -Fqx "# car-finder: $PWD" "$unit"; then
  echo "Another car-finder service already exists. No changes made." >&2
  exit 1
fi
cat > "$unit" <<UNIT
# car-finder: $PWD
[Unit]
Description=Car Finder

[Service]
Type=simple
WorkingDirectory=$PWD
ExecStart="$(command -v node)" --env-file-if-exists=.env "$PWD/server.mjs"
Restart=on-failure
RestartSec=30
UMask=0077

[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable car-finder.service
systemctl --user restart car-finder.service
