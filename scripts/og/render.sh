#!/bin/sh
# Renders the link preview cards from scripts/og/card.html with headless Chrome.
# Run "npm install" first: the template loads its fonts from node_modules.
#
#   sh scripts/og/render.sh            writes the cards to public/
#   sh scripts/og/render.sh some/dir   writes them to another folder to review first
set -eu

# Path to the Chrome or Chromium binary. The default is the macOS location.
# To use another one, set CHROME when running the script, for example:
#   CHROME=/usr/bin/chromium sh scripts/og/render.sh
chrome=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}

here=$(cd "$(dirname "$0")" && pwd)
out=${1:-"$here/../../public"}
mkdir -p "$out"
out=$(cd "$out" && pwd)

# card <file> <query string>
card() {
  "$chrome" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --window-size=1200,630 --virtual-time-budget=3000 \
    --screenshot="$out/$1" "file://$here/card.html?$2" >/dev/null 2>&1
  echo "wrote $out/$1"
}

card og.png "top=tehilafavourite.github.io&place=London%2C%20UK&title=Favour%20(Ugbedeojo)%20Ajaye&line=Smart%20contract%20engineer%20%C2%B7%20Rust%20%C2%B7%20Security%20%C2%B7%20Backend"

card og-erc4626-inflation-attack.png "top=tehilafavourite.github.io&place=Favour%20(Ugbedeojo)%20Ajaye&title=ERC-4626%20inflation%20attack%20calculator&line=Work%20through%20the%20rounding%20with%20your%20own%20numbers&size=72"
