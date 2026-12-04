#!/usr/bin/env bash
set -euo pipefail
cd /home/baadalvm/libraryApp
backend/.venv/bin/python scripts/check-media-volume.py
mkdir -p "$HOME/.config/systemd/user"
cp .setup/systemd/user/library-*.service "$HOME/.config/systemd/user/"
systemctl --user daemon-reload
systemctl --user enable --now library-api.service library-membership-worker.service library-identity-replica.service library-sdi-worker.service
