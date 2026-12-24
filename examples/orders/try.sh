#!/bin/bash
# Builds the example, starts one API and two workers, kills one worker in the middle of a
# step, stops another politely and checks how the orders end.
# Usage: examples/orders/try.sh   (from the workspace root; needs curl)
# ORDERS_DATABASE=mysql://... (or mariadb://) runs it on a server instead of a SQLite file.
# Give it an empty database.
set -u
work=$(mktemp -d)
orders=$work/orders
export DATABASE=${ORDERS_DATABASE:-$work/orders.db} PACK_MS=2000
failed=0

expect() { # name, wanted, got
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: wanted [$2], got [$3]"; failed=1; fi
}
until_true() { # command...: try for 15 seconds
  for _ in $(seq 300); do "$@" && return; sleep 0.05; done; return 1
}
start() { # role, name: prints nothing, sets $pid
  ROLE=$1 WORKER_NAME=$2 PORT=0 "$orders" > "$work/$2.log" 2>&1 & pid=$!
}
post() { curl -s -m 5 -o /dev/null -w '%{http_code}' -H 'content-type: application/json' -d "$2" "$url$1"; }
show() { curl -s -m 5 "$url/orders/$1"; }
is() { [[ $(show "$1") == *"$2"* ]]; }
packer() { grep -l "packing order $1" "$work"/w?.log | head -1 | sed 's/.*\/\(w.\)\.log/\1/'; }
packing() { [ -n "$(packer "$1")" ]; }

blood build artery.examples.orders.main -o "$orders" || exit 1
"$orders" setup || exit 1

start api api; api=$pid
until_true grep -q listening "$work/api.log" || { cat "$work/api.log"; exit 1; }
url=http://localhost:$(sed -n 's/listening on //p' "$work/api.log")
declare -A worker
start worker w1; worker[w1]=$pid
start worker w2; worker[w2]=$pid

expect "an order is placed" 201 "$(post /orders '{"order":7}')"
expect "placing it again is the same order" 201 "$(post /orders '{"order":7}')"
until_true is 7 '"status":"Waiting"'
expect "a worker charges it and it waits for approval" '{"status":"Waiting","result":"","charges":1,"charge_ran":1,"pack_ran":0}' "$(show 7)"
expect "bruno may not approve" 403 "$(post /orders/7/approve '{"by":"bruno"}')"
expect "ana may" 204 "$(post /orders/7/approve '{"by":"ana"}')"

until_true packing 7
dead=$(packer 7)
kill -9 "${worker[$dead]}"; wait "${worker[$dead]}" 2>/dev/null
"$orders" express on
until_true is 7 '"status":"Completed"'
expect "$dead is killed while packing; the other ends it: charged once, packed again, new flag seen" \
  '{"status":"Completed","result":"\"approved by ana, sent by express\"","charges":1,"charge_ran":1,"pack_ran":2}' "$(show 7)"

# Both workers again, and one is asked to stop while packing.
start worker "$dead"; worker[$dead]=$pid
post /orders '{"order":8}' >/dev/null
until_true is 8 '"status":"Waiting"'
post /orders/8/approve '{"by":"ana"}' >/dev/null
until_true packing 8
polite=$(packer 8)
kill -TERM "${worker[$polite]}"; wait "${worker[$polite]}"
expect "$polite stops with SIGTERM" 0 "$?"
# Far less than the 5 seconds of its lease: the run was given back, not abandoned.
started=$(date +%s%N)
until_true is 8 '"status":"Completed"'
quick=$(( ($(date +%s%N) - started) / 1000000 < 2000 ))
expect "its step was kept and another worker went on at once" \
  '{"status":"Completed","result":"\"approved by ana, sent by express\"","charges":1,"charge_ran":1,"pack_ran":1} 1' "$(show 8) $quick"

expect "the API executed no step" "" "$(grep packing "$work/api.log")"

kill "${worker[w1]}" "${worker[w2]}" "$api" 2>/dev/null
wait
rm -r "$work"
exit $failed
