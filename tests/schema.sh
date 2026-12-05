#!/usr/bin/env bash
# A bad edit to the programme data, or to the updates, must stop the build, so the live site stays on its last good version.
set -uo pipefail
cd "$(dirname "$0")/.."
fail=0
check() { # fixture, text the error must contain, description
  out=$(PROGRAMME_FILE="tests/fixtures/$1" pnpm astro build --outDir /tmp/nelli-schema-dist 2>&1); code=$?
  if [ $code -eq 0 ]; then echo "FAIL: the build accepted $3"; fail=1; return; fi
  if ! echo "$out" | grep -q "$2"; then echo "FAIL: the build failed on $3, but not with \"$2\":"; echo "$out" | grep -iE "error|programme" | head -5; fail=1; return; fi
  echo "PASS: $3 stops the build"
}
check bad-programme.json "date" "a programme day with no date"
check gap-programme.json "2026-12-23" "a programme with 23 December missing"
check weekday-programme.json "weekday" "a weekday that does not match its date"
# The same for the updates the editors post (src/content/updates.json).
out=$(UPDATES_FILE="tests/fixtures/bad-updates.json" pnpm astro build --outDir /tmp/nelli-schema-dist 2>&1); code=$?
if [ $code -eq 0 ]; then echo "FAIL: the build accepted an update with HTML in it"; fail=1
elif ! echo "$out" | grep -q "updates: post 1 (20261225-0942)"; then echo "FAIL: the build failed on an update with HTML, but not naming it:"; echo "$out" | grep -iE "error|updates" | head -5; fail=1
else echo "PASS: an update with HTML in it stops the build"; fi
out=$(UPDATES_FILE="tests/fixtures/bad-media-updates.json" pnpm astro build --outDir /tmp/nelli-schema-dist 2>&1); code=$?
if [ $code -eq 0 ]; then echo "FAIL: the build accepted a photo from outside the media store"; fail=1
elif ! echo "$out" | grep -q "the photo must be a file in the media store"; then echo "FAIL: the build failed on a photo from elsewhere, but not saying so:"; echo "$out" | grep -iE "error|updates" | head -5; fail=1
else echo "PASS: a photo from outside the media store stops the build"; fi
exit $fail
