#!/bin/bash
# Builds the server, talks to it over HTTP, restarts it and checks what stayed.
# Usage: examples/config-server/try.sh   (from the workspace root)
set -u
work=$(mktemp -d)
binary=$work/config-server
export ARTERY_TOKEN=local-try-token-0001 ARTERY_KEY=local-try-key-000001 DATABASE=$work/config.db PORT=0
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
stop() { kill -TERM "$pid"; wait "$pid"; }
auth=(-H "Authorization: Bearer $ARTERY_TOKEN")
get() { curl -s -m 5 "${auth[@]}" "$url$1"; }
status() { curl -s -m 5 -o /dev/null -w '%{http_code}' "$@"; }

blood build artery.examples.config_server.main -o "$binary" || exit 1

start
expect "health is open" ok "$(curl -s -m 5 "$url/health")"
expect "the rest needs the token" 401 "$(status "$url/config/shop/production")"
expect "a wrong token is refused" 401 "$(status -H 'Authorization: Bearer nope' "$url/config/shop/production")"
expect "nothing stored yet" 404 "$(status "${auth[@]}" "$url/config/shop/production")"
expect "a value is stored" '{"version":1}' "$(curl -s -m 5 "${auth[@]}" -X PUT -d '"Shop"' "$url/config/shop/production/site.name")"
expect "a secret is stored" '{"version":2}' "$(curl -s -m 5 "${auth[@]}" -X PUT -d 'hunter2' "$url/config/shop/production/db.password?secret=true")"
expect "secrets are left out" '{"site.name":"Shop"}' "$(get /config/shop/production)"
expect "a bad key is refused" 422 "$(status "${auth[@]}" -X PUT -d 1 "$url/config/shop/production/bad..key")"
expect "an unknown route" 404 "$(status "${auth[@]}" "$url/nope")"
trace=4bf92f3577b34da6a3ce929d0e0e4736
curl -s -m 5 -o /dev/null "${auth[@]}" -H "traceparent: 00-$trace-00f067aa0ba902b7-01" -X PUT -d 3 "$url/config/shop/production/site.size"
expect "one request is one trace" 1 "$(get "/traces/$trace" | grep -c '"http:matched".*"config:published".*"http:response"')"
stop
expect "it stops cleanly" 0 "$?"

start
expect "values survive a restart" '{"site.name":"Shop","site.size":3}' "$(get /config/shop/production)"
stop

ARTERY_KEY=another-try-key-0001 start
expect "a wrong key does not open it" 500 "$(status "${auth[@]}" "$url/config/shop/production")"
expect "and the log says why" 1 "$(grep -c 'ARTERY_KEY does not open the secret db.password' "$work/log")"
stop

if cat "$DATABASE"* | grep -qa hunter2; then secret=found; else secret=absent; fi
expect "the secret is not in the file" absent "$secret"
if cat "$DATABASE"* | grep -qa Shop; then plain=found; else plain=absent; fi
expect "ordinary values are" found "$plain"

rm -r "$work"
exit $failed
