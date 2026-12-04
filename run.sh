#!/usr/bin/env bash
# Starts Tasty Bites on macOS / Linux.
cd "$(dirname "$0")/backend" || exit 1
python3 -m pip install -r requirements.txt
python3 app.py
