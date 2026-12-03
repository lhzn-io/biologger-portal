#!/bin/bash
# Build the user guide the hub serves at /docs/guide/ (deploy/compose.yaml mounts PORTAL_HUB_DOCS read-only), in
# the house theme (lhzn-sphinx-theme). The hub serves new files at once; no restart is needed. The published viewer
# (whoi-mpg.lhzn.io) takes them at its next publish (deploy/cloudflare/publish.sh).
#
# biologger-sim's documentation is its own site, https://biologger-sim.docs.lhzn.io/, built by Cloudflare
# Pages from that repository on every push to main; /docs/sim/ links redirect there.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="${PORTAL_HUB_DOCS:-$HOME/.local/share/biologger-portal/docs}"
mkdir -p "$OUT/guide"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
uvx --from "sphinx>=8" --with "lhzn-sphinx-theme>=0.1.1,<0.2" --with "sphinxcontrib-bibtex>=2.6" sphinx-build -b html -q "$HERE/../docs/src" "$tmp/guide"
rsync -a --delete "$tmp/guide/" "$OUT/guide/"
echo "guide built into $OUT/guide"
