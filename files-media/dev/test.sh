#!/bin/sh
# Tests the panel with stand-ins for Herdr's modules, and the download script. Needs macOS, Node 24+ and ffmpeg.
cd "$(dirname "$0")" || exit 1
./test-download.sh & download=$!
node --import ./test/stubs/register.mjs --test --test-timeout=30000 test/*.test.mjs; panel=$?
wait $download && exit $panel
