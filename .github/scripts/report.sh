#!/bin/bash
# Opens one issue while Artery fails on the newest Blood, and closes it when all passes again.
set -euo pipefail
title="Artery fails on the newest Blood"
# Not `--author`: that goes through GitHub's search, which misses issues of the Actions bot.
open=$(gh issue list -R "$GITHUB_REPOSITORY" --state open --limit 500 --json number,title,author \
  --jq "[.[] | select(.title == \"$title\" and .author.is_bot)][0].number // empty")

if [ "$FOUND" = success ] && [ "$TESTS" = success ] && [ "$NEW_APP" = success ]; then
  [ -z "$open" ] || gh issue close "$open" -R "$GITHUB_REPOSITORY" --comment "Everything passes on Blood $BLOOD: $RUN"
  exit 0
fi

body="Blood ${BLOOD:-(version not found)}

| | |
| --- | --- |
| Finding the newest Blood | $FOUND |
| Checking and testing Artery | $TESTS |
| Installing the last release and making an app | $NEW_APP |

What failed: $RUN

This issue closes by itself when everything passes."
# One issue, not one a day: its text follows the last run.
if [ -n "$open" ]; then
  gh issue edit "$open" -R "$GITHUB_REPOSITORY" --body "$body"
else
  gh issue create -R "$GITHUB_REPOSITORY" --title "$title" --body "$body"
fi
