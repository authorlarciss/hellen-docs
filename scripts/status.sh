#!/usr/bin/env sh
# Показать текущие head-коммиты и dirty-state всех Hellen-репозиториев.
set -eu
cd "$(dirname "$0")/../.."
for d in hellen-docs hellen-harness hellen-runtime hellen-agora hellen-storage hellen-ui hellen-desk hellen-axis hellen-alphabet hellen-notes hellen-media; do
  if [ -d "$d/.git" ]; then
    printf '\n## %s\n' "$d"
    git -C "$d" status --short --branch | head -8
    git -C "$d" log --oneline -1
  else
    printf '\n## %s (missing)\n' "$d"
  fi
done
printf '\n## versions\n'
grep -h '__version__' hellen-ui/hellen_ui/mu/public/__init__.py 2>/dev/null | head -1 || true
grep -h '"version"' hellen-desk/package.json 2>/dev/null | head -1 || true
