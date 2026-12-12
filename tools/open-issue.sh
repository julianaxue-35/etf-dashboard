#!/usr/bin/env bash
# Usage: open-issue.sh digest|july|july2027   (needs GH_TOKEN with issues: write)
set -euo pipefail
kind="$1"
dir="$(mktemp -d)"
node tools/issues.mjs "$kind" > "$dir/issue.md"
[ -s "$dir/issue.md" ] || { echo "Nothing to open."; exit 0; }
title="$(head -n 1 "$dir/issue.md")"
tail -n +3 "$dir/issue.md" > "$dir/body.md"
titles="$(gh issue list --state all --limit 200 --json title --jq '.[].title')"
if grep -qxF "$title" <<< "$titles"; then echo "Already opened: $title"; exit 0; fi
label=reminder
[ "$kind" = digest ] && label=digest
gh label create "$label" --force
if [ "$kind" = digest ]; then     # keep only the newest digest open
  for n in $(gh issue list --label digest --state open --json number --jq '.[].number'); do gh issue close "$n"; done
fi
gh issue create --title "$title" --body-file "$dir/body.md" --label "$label" --assignee "${GITHUB_REPOSITORY_OWNER}"
