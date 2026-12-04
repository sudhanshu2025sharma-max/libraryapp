#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
ip_file="$project_dir/.setup/phone-ip"
adb_bin="$project_dir/.android-sdk/platform-tools/adb"
if [[ ! -x "$adb_bin" ]]; then
  adb_bin="$(command -v adb || true)"
fi
if [[ -z "$adb_bin" ]]; then
  echo 'ADB was not found. Install Android platform-tools first.' >&2
  exit 1
fi

valid_ip() {
  local value="$1" octet
  local -a octets
  [[ "$value" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || return 1
  IFS=. read -r -a octets <<< "$value"
  for octet in "${octets[@]}"; do
    ((10#$octet <= 255)) || return 1
  done
}

phone_ip=''
if [[ -f "$ip_file" ]]; then
  IFS= read -r phone_ip < "$ip_file" || true
  if ! valid_ip "$phone_ip"; then
    phone_ip=''
  fi
fi

if [[ -n "$phone_ip" ]]; then
  while true; do
    read -r -p "Use saved phone IP $phone_ip? [Y/n]: " answer
    case "$answer" in
      ''|y|Y|yes|YES) break ;;
      n|N|no|NO) phone_ip=''; break ;;
      *) echo 'Enter y or n.' ;;
    esac
  done
fi

while [[ -z "$phone_ip" ]]; do
  read -r -p 'Phone IP address: ' phone_ip
  if ! valid_ip "$phone_ip"; then
    echo 'Enter a valid IPv4 address, for example 10.156.240.50.'
    phone_ip=''
  fi
done

mkdir -p -- "$(dirname -- "$ip_file")"
printf '%s\n' "$phone_ip" > "$ip_file"

echo 'Use the port on the main Wireless debugging screen, not the pairing port.'
while true; do
  read -r -p 'Wireless debugging port: ' phone_port
  if [[ "$phone_port" =~ ^[0-9]{1,5}$ ]] &&
    ((10#$phone_port >= 1 && 10#$phone_port <= 65535)); then
    phone_port="$((10#$phone_port))"
    break
  fi
  echo 'Enter a port number between 1 and 65535.'
done

device="$phone_ip:$phone_port"
echo "Connecting to $device..."
if ! "$adb_bin" connect "$device"; then
  echo 'Connection failed. Check Wi-Fi and the current Wireless debugging port.' >&2
  exit 1
fi
if [[ "$("$adb_bin" -s "$device" get-state 2>/dev/null || true)" != device ]]; then
  echo 'The phone is not ready. Check Wireless debugging and pairing, then retry.' >&2
  exit 1
fi

# Wireless debugging can leave older ports for the same phone in ADB's list.
while read -r serial state rest; do
  if [[ "$serial" == "$phone_ip:"* && "$serial" != "$device" ]]; then
    "$adb_bin" disconnect "$serial" || true
  fi
done < <("$adb_bin" devices)

"$adb_bin" -s "$device" reverse tcp:8081 tcp:8081
"$adb_bin" -s "$device" reverse tcp:8787 tcp:8787
echo
echo "Connected to $device. Forwarded Metro (8081) and Library API (8787)."
"$adb_bin" -s "$device" reverse --list

if command -v curl >/dev/null 2>&1; then
  if ! curl --noproxy '*' --fail --silent --max-time 3 \
    http://127.0.0.1:8081/status | grep -q 'packager-status:running'; then
    echo 'Metro is not ready. In another terminal, run:'
    echo "  cd $project_dir/mobile && npm start"
  fi
  if ! curl --noproxy '*' --fail --silent --max-time 3 \
    http://127.0.0.1:8787/api/health/ >/dev/null; then
    echo 'Library API is not ready. Check: systemctl --user status library-api.service'
  fi
fi
