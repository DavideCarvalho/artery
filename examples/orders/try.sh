#!/bin/bash
# Builds the example, kills it in the middle of an order and checks how the order ends.
# Usage: examples/orders/try.sh   (from the workspace root)
set -u
work=$(mktemp -d)
orders=$work/orders
export DATABASE=$work/orders.db PACK_MS=600
failed=0

expect() { # name, wanted, got
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: wanted [$2], got [$3]"; failed=1; fi
}

blood build artery.examples.orders.main -o "$orders" || exit 1

expect "an order is placed" run-1 "$($orders place 7)"
expect "placing it again is the same order" run-1 "$($orders place 7)"
expect "it is charged and waits for approval" "run-1: Waiting" "$($orders work)"
$orders approve 7 bruno 2>/dev/null
expect "bruno may not approve" 3 "$?"
expect "so there is nothing to do" "" "$($orders work)"
$orders approve 7 ana
expect "ana may" 0 "$?"

$orders work &
pid=$!
for _ in $(seq 50); do
  case "$($orders show 7)" in *pack_ran=1) break ;; esac
  sleep 0.05
done
kill -9 $pid
wait $pid 2>/dev/null
expect "the worker is killed while packing" 'Running  charges=1 charge_ran=1 pack_ran=1' "$($orders show 7)"
$orders express on

for _ in $(seq 60); do # until the dead worker's lease is over
  case "$($orders work)" in *Completed) break ;; esac
  sleep 0.1
done
expect "another finishes: charged once, packed again, new flag seen" \
  'Completed "approved by ana, sent by express" charges=1 charge_ran=1 pack_ran=2' "$($orders show 7)"

rm -r "$work"
exit $failed
