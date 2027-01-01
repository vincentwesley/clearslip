#!/usr/bin/env bash
# The last step of .github/workflows/newest-rules.yml: puts a finished refresh (scripts/refresh.ts) on the branch rules/newest and
# opens or updates its pull request. The branch belongs to the workflow alone, so it may be replaced each time.
#   scripts/offer-refresh.sh <folder with change.patch, title.txt and body.md>
set -euo pipefail
from=$1
branch=rules/newest
title=$(head -n 1 "$from/title.txt")

# Only list files, the version and the changelog may change. Anything else means that something went wrong on the way here.
git apply --index "$from/change.patch"
odd=$(git diff --cached --name-only | grep -vE '^(lists/(easylist|easyprivacy)\.txt|lists/SOURCES\.json|vendor/ubo/.+|static/manifest\.json|package(-lock)?\.json|CHANGELOG\.md)$' || true)
if [ -n "$odd" ]; then
  echo "A refresh must not change these files:"
  echo "$odd"
  exit 1
fi

git checkout -q -B "$branch"
git -c user.name=vincentwesley -c user.email=221810966+vincentwesley@users.noreply.github.com commit -qm "$title"
git push -q --force origin "$branch"

open=$(gh pr list --head "$branch" --state open --json number --jq '.[0].number // empty')
if [ -n "$open" ]; then
  gh pr edit "$open" --title "$title" --body-file "$from/body.md"
elif ! gh pr create --base main --head "$branch" --title "$title" --body-file "$from/body.md"; then
  # A repo can forbid its workflows to open pull requests (Settings > Actions > General). Then an issue leads to the same button.
  link="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/compare/main...$branch?expand=1"
  printf 'GitHub did not let the workflow open a pull request. Open it here with one click: %s\n\nTo have that done for you next time: Settings > Actions > General > tick "Allow GitHub Actions to create and approve pull requests" > Save.\n\n---\n\n' "$link" | cat - "$from/body.md" > "$from/issue.md"
  gh issue create --title "$title" --body-file "$from/issue.md"
fi
