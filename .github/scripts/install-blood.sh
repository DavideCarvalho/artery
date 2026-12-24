#!/bin/bash
# Installs Blood $BLOOD on a GitHub machine.
set -euo pipefail
sudo apt-get update -qq
sudo apt-get install -y -qq --no-install-recommends clang lld >/dev/null
curl -fsSL --retry 3 -o "$RUNNER_TEMP/install-blood.sh" \
  "https://raw.githubusercontent.com/anomalyco/blood/v$BLOOD/tools/install/install.sh"
sh "$RUNNER_TEMP/install-blood.sh" --version "$BLOOD"
echo "$HOME/.blood/bin" >> "$GITHUB_PATH"
"$HOME/.blood/bin/blood" --version
