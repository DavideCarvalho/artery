#!/bin/bash
# usage: test-part.sh PART PARTS   tests every PARTS-th package, starting at PART, and names those that fail
set -uo pipefail
failed=()
at=0
for tests in $(find packages examples -maxdepth 4 -name '*_tests.blood' -not -path '*/.*' -not -path '*/node_modules/*' | cut -d/ -f1,2 | sort -u); do
  at=$((at + 1))
  [ $(((at - 1) % $2 + 1)) = "$1" ] || continue
  echo "::group::$tests"
  blood test "$tests" --timeout=200 && passed=1 || passed=
  echo "::endgroup::"
  [ -n "$passed" ] || { failed+=("$tests"); echo "::error::$tests fails"; }
done
[ "$at" -gt 0 ] || { echo "found no tests"; exit 1; }
[ ${#failed[@]} = 0 ] || { printf 'failed: %s\n' "${failed[*]}"; exit 1; }
