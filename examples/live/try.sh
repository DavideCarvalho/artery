#!/bin/bash
# Builds the server and talks to it with curl and Node's own WebSocket and fetch.
# Usage: examples/live/try.sh   (from the workspace root; needs Node 22 or newer)
set -u
export TMPDIR=${TMPDIR:-$PWD/.tmp}
mkdir -p "$TMPDIR"
work=$(mktemp -d)
binary=$work/live
export LIVE_TOKEN=local-try-token-0001 PORT=0
failed=0
pid=

expect() { # name, wanted, got
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: wanted [$2], got [$3]"; failed=1; fi
}
start() {
  "$binary" 2>"$work/log" &
  pid=$!
  for _ in $(seq 50); do
    url=$(grep -o 'http://[0-9.:]*' "$work/log") && return
    sleep 0.1
  done
  cat "$work/log"; exit 1
}
stop() { kill -TERM "$pid" && wait "$pid"; local code=$?; pid=; return $code; }
trap '[ -n "$pid" ] && kill -KILL "$pid" 2>/dev/null; rm -r "$work"' EXIT
clients() { timeout 30 node examples/live/clients.mjs "$1" "$url" || failed=1; }
publish() { curl -s -m 5 -H "Authorization: Bearer $LIVE_TOKEN" --data-binary "$2" "$url/publish?topic=$1" | grep -o '[0-9]\+'; }
status() { curl -s -m 5 -o /dev/null -w '%{http_code}' "$@"; }
saw() { grep -c -- "$1" "$2"; }

blood build artery.examples.live.main -o "$binary" || exit 1
start

expect "the page is served" 1 "$(curl -s -m 5 "$url/" | grep -c '<title>Live room</title>')"

curl -sN -m 30 "$url/events?topic=chat/lobby" >"$work/sse" &
stream=$!
sleep 0.3
clients chat
kill "$stream" 2>/dev/null; wait "$stream" 2>/dev/null
expect "an event stream sees what sockets say" 1 "$(saw 'data: {"topic":"chat/lobby","data":"ana: oi"}' "$work/sse")"
expect "and what HTTP publishes" 1 "$(saw '"data":"from http"' "$work/sse")"
expect "it starts with a retry delay" 1 "$(saw '^retry: 1000' "$work/sse")"

first=$(publish chat/lobby one)
publish chat/lobby two >/dev/null
publish chat/lobby three >/dev/null
resumed=$(curl -sN -m 1 -H "Last-Event-ID: $first" "$url/events?topic=chat/lobby" | grep -o '"data":"[a-z]*"' | tr '\n' ' ')
expect "Last-Event-ID replays what was missed" '"data":"two" "data":"three" ' "$resumed"
expect "an id too old is reported as a gap" 1 "$(curl -sN -m 1 -H 'Last-Event-ID: 1' "$url/events?topic=chat/lobby" | grep -c '^event: artery:gap')"

big=$(head -c 60000 /dev/zero | tr '\0' y)
mark=$(publish chat/big start)
for _ in 1 2 3 4; do publish chat/big "$big" >/dev/null; done
expect "a long replay reaches a stream whole" 4 "$(curl -sN -m 1 -H "Last-Event-ID: $mark" "$url/events?topic=chat/big" | grep -c yyyyyyyy)"

clients refusals
expect "a wrong Origin is answered 403" 403 "$(status -H 'Origin: http://evil.test' -H 'Upgrade: websocket' -H 'Connection: Upgrade' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' "$url/ws?name=eve")"
expect "a plain GET on the socket is answered 426" 426 "$(status "$url/ws?name=ana")"
expect "a topic without a rule cannot be streamed" 403 "$(status "$url/events?topic=secret")"
expect "one's own topic can" 1 "$(curl -sN -m 1 "$url/events?topic=users/ana&name=ana" | grep -c '^retry:')"
expect "another's cannot" 403 "$(status "$url/events?topic=users/ana&name=eve")"

clients slow
expect "the slow socket is reported" 1 "$(saw 'broadcast:dropped.*slow socket' "$work/log")"
expect "the slow stream is reported" 1 "$(saw 'broadcast:dropped.*slow stream' "$work/log")"
sleep 0.5
clients gone
clients latency

curl -sN -m 30 "$url/events?topic=chat/lobby" >"$work/sse" &
stream=$!
timeout 30 node examples/live/clients.mjs stop "$url" >"$work/stop" &
waiter=$!
for _ in $(seq 50); do grep -q ready "$work/stop" && break; sleep 0.1; done
last=$(publish chat/lobby bye)
began=$(date +%s%N)
stop
expect "it stops cleanly" 0 "$?"
expect "and quickly" yes "$([ $((($(date +%s%N) - began) / 1000000)) -lt 3000 ] && echo yes || echo no)"
wait "$stream"
expect "the open stream is ended" 0 "$?"
wait "$waiter" || failed=1
grep -v '^ready' "$work/stop"

start
expect "after a restart an old id is a gap" 1 "$(curl -sN -m 1 -H "Last-Event-ID: $last" "$url/events?topic=chat/lobby" | grep -c '^event: artery:gap')"
stop
expect "it stops cleanly again" 0 "$?"

exit $failed
