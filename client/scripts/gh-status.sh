#!/usr/bin/env bash
# Move an issue on the PongHub project board.
# Usage: client/scripts/gh-status.sh <issue-number> "<Status>"
#   Status: "To triage" | Backlog | Ready | "In progress" | "In review" | Done
# Needs: gh auth refresh -s project
set -euo pipefail

ISSUE="${1:?issue number required}"
STATUS="${2:?status required}"
OWNER=ape-dips
REPO=ponghub
PROJECT=1

PROJECT_ID=$(gh project view "$PROJECT" --owner "$OWNER" --format json --jq .id)
FIELDS=$(gh project field-list "$PROJECT" --owner "$OWNER" --format json)
FIELD_ID=$(jq -r '.fields[] | select(.name=="Status") | .id' <<<"$FIELDS")
OPTION_ID=$(jq -r --arg s "$STATUS" '.fields[] | select(.name=="Status") | .options[] | select(.name==$s) | .id' <<<"$FIELDS")
[ -n "$OPTION_ID" ] || { echo "Unknown status: $STATUS" >&2; exit 1; }

# Add the issue to the board if it isn't there yet (idempotent; returns the item id).
ITEM_ID=$(gh project item-add "$PROJECT" --owner "$OWNER" \
  --url "https://github.com/$OWNER/$REPO/issues/$ISSUE" --format json --jq .id)

gh project item-edit --project-id "$PROJECT_ID" --id "$ITEM_ID" \
  --field-id "$FIELD_ID" --single-select-option-id "$OPTION_ID" >/dev/null
echo "#$ISSUE → $STATUS"
