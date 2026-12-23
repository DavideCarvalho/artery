#!/bin/bash
# Builds the chat and talks to it with curl, over the demo model.
# Usage: examples/chat/try.sh   (from the workspace root)
set -u
export TMPDIR=${TMPDIR:-$PWD/.tmp}
mkdir -p "$TMPDIR"
work=$(mktemp -d)
unset ANTHROPIC_API_KEY
export PORT=0 CHAT_DB=$work/chat.db CHAT_PAGE=$work
echo '<title>Chat</title>' >"$work/index.html"
echo '// page' >"$work/chat.js"
failed=0
pid=

expect() { # name, wanted, got
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: wanted [$2], got [$3]"; failed=1; fi
}
start() {
  "$work/chat" 2>"$work/log" &
  pid=$!
  for _ in $(seq 50); do
    url=$(grep -o 'http://[0-9.:]*' "$work/log") && return
    sleep 0.1
  done
  cat "$work/log"; exit 1
}
stop() { kill -TERM "$pid" && wait "$pid"; local code=$?; pid=; return $code; }
trap '[ -n "$pid" ] && kill -KILL "$pid" 2>/dev/null; rm -r "$work"' EXIT

post() { curl -sN -m 20 -H "cookie: $me" -H 'content-type: application/json' "$url/api/chat" -d "$1"; }
said() { echo "{\"id\":\"$1\",\"trigger\":\"submit-message\",\"messages\":[{\"id\":\"$2\",\"role\":\"user\",\"parts\":[{\"type\":\"text\",\"text\":\"$3\"}]}]}"; }
answered() { echo "{\"id\":\"$1\",\"trigger\":\"submit-message\",\"messages\":[{\"id\":\"a\",\"role\":\"assistant\",\"parts\":[{\"type\":\"tool-send_umbrella\",\"state\":\"approval-responded\",\"approval\":{\"id\":\"$2\",\"approved\":$3}}]}]}"; }
stored() { curl -s -m 5 -H "cookie: $me" "$url/api/chat/$1"; }
umbrellas() { grep -c 'an umbrella goes to' "$work/log"; }

blood build artery.examples.chat.main -o "$work/chat" || exit 1
start

me=$(curl -si -m 5 "$url/" | grep -io 'visitor=[^;]*')
expect "a visitor gets a cookie" 44 "${#me}"
expect "without one there is no chat" 401 "$(curl -s -m 5 -o /dev/null -w '%{http_code}' -H 'content-type: application/json' "$url/api/chat" -d "$(said c1 m1 hi)")"

post "$(said c1 m1 Hello)" >"$work/slow" &
slow=$!
sleep 0.6
expect "the answer arrives while it is written" 1 "$(grep -c '"delta":"This"' "$work/slow")"
expect "and is not over yet" 0 "$(grep -c 'DONE' "$work/slow")"
post "$(said c2 m1 'What is the weather in Lisbon?')" >"$work/quick"
expect "a tool answers another chat meanwhile" 1 "$(grep -c 'tool-output-available.*"city":"Lisbon"' "$work/quick")"
expect "while the first is still going" 0 "$(grep -c 'DONE' "$work/slow")"
wait "$slow"
expect "the first ends well" 1 "$(grep -c '"finishReason":"stop"' "$work/slow")"

ask=$(post "$(said c3 m1 'Send an umbrella to Porto')" | grep -o '"approvalId":"[^"]*"' | cut -d'"' -f4)
expect "an action waits" 0 "$(umbrellas)"
for _ in 1 2 3 4; do post "$(answered c3 "$ask" true)" >/dev/null & done
sleep 0.2
stop; expect "it stops cleanly while answering" 0 $?
expect "four equal approvals send one umbrella" 1 "$(umbrellas)"
start
expect "and the chat says so" 1 "$(stored c3 | grep -o 'output-available' | wc -l)"
post "$(answered c3 "$ask" true)" >/dev/null
expect "nor does one more after a restart" 0 "$(umbrellas)"

expect "chats outlive the process" 1 "$(stored c2 | grep -c Lisbon)"
me='visitor=00000000-0000-0000-0000-000000000000'
expect "they are of one visitor only" '[]' "$(stored c2)"
expect "whose approvals are nobody else's" 1 "$(post "$(answered c3 "$ask" true)" | grep -c 'no such action')"
stop; expect "it stops cleanly" 0 $?
[ $failed = 0 ] && echo "all good"
exit $failed
