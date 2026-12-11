#!/usr/bin/env bash
# Make a fresh CanvasFlow test vault outside this repo.
#
# Usage: skill/testing/setup.sh <new folder>
#
# Copies skill/testing/vault to the new folder, builds the plugin and installs it
# there, links the skill into the vault's .claude/skills (a link, so edits to
# skill/canvasflow show up straight away), and commits the starting state with
# git so `git diff` shows what an agent changed.
set -euo pipefail

if [ $# -ne 1 ]; then
  echo "Usage: $0 <new folder>" >&2
  exit 2
fi

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
DEST="$1"

if [ -e "$DEST" ]; then
  echo "$DEST already exists. Pick a new folder, or delete the old test vault first." >&2
  exit 1
fi

# Build the plugin. (If you have a .vault-plugin-dir, the build also copies
# itself there, as it always does.)
if [ ! -d "$REPO/node_modules" ]; then
  (cd "$REPO" && npm install)
fi
(cd "$REPO" && npm run build)

cp -R "$REPO/skill/testing/vault" "$DEST"
DEST="$(cd "$DEST" && pwd)"

mkdir -p "$DEST/.obsidian/plugins/canvasflow"
cp "$REPO/main.js" "$REPO/manifest.json" "$REPO/styles.css" "$DEST/.obsidian/plugins/canvasflow/"

mkdir -p "$DEST/.claude/skills"
ln -s "$REPO/skill/canvasflow" "$DEST/.claude/skills/canvasflow"

cd "$DEST"
cat > .gitignore <<'EOF'
.obsidian/
.claude/
.trash/
EOF
git init -q
git add -A
git -c user.name="CanvasFlow test" -c user.email="test@example.invalid" commit -q -m "Test vault as set up"

cat <<EOF

Test vault ready: $DEST

Next:
  1. Open it in Obsidian (Open folder as vault). Turn off Restricted mode if asked;
     CanvasFlow is already switched on.
  2. In a terminal: cd "$DEST" && claude
  3. Follow skill/testing/README.md in the CanvasFlow repo.
EOF
