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
json=(-H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream')
meta='"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}'
rpc() { printf '{"jsonrpc":"2.0","id":1,"method":"%s","params":{%s}}' "$1" "$2"; }
# The status goes on a second line, after the body.
send() { curl -s -m 5 -w '\n%{http_code}' "${json[@]}" "$@" "$url/mcp"; }
old() { send "${auth[@]}" -d "$(rpc "$1" "$2")"; } # method, params: a handshake revision
new() { # method, params before _meta, tool name: revision 2026-07-28
  send "${auth[@]}" -H 'MCP-Protocol-Version: 2026-07-28' -H "Mcp-Method: $1" ${3:+-H "Mcp-Name: $3"} -d "$(rpc "$1" "$2$meta")"
}
has() { # name, wanted part, got
  case "$3" in *"$2"*) echo "ok    $1" ;; *) echo "FAIL  $1: no [$2] in [$3]"; failed=1 ;; esac
}
call() { printf '"name":"%s","arguments":%s,' "$1" "$2"; } # tool, arguments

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

has "mcp: initialize" '"protocolVersion":"2025-11-25"' "$(old initialize '"protocolVersion":"2025-11-25"')"
expect "mcp: a notification is accepted" 202 "$(status "${auth[@]}" "${json[@]}" -d '{"jsonrpc":"2.0","method":"notifications/initialized"}' "$url/mcp")"
has "mcp: handshake tools/list" '"name":"config_get_entry"' "$(old tools/list '')"
has "mcp: discover" '"supportedVersions":["2026-07-28","2025-11-25"' "$(new server/discover '')"
has "mcp: tools/list" '"resultType":"complete"' "$(new tools/list '')"
everything=
for one in 'config_list_scopes {}' 'config_list_entries {"app":"shop"}' 'config_get_entry {"app":"shop","key":"db.password"}' \
  'config_list_versions {"app":"shop"}' 'config_diff_versions {"app":"shop","from":1,"to":2}' 'config_list_audit {"app":"shop"}'; do
  name=${one%% *}
  answer=$(new tools/call "$(call "$name" "${one#* }")" "$name")
  has "mcp: $name" '"isError":false' "$answer"
  everything+=$answer
  answer=$(old tools/call "\"name\":\"$name\",\"arguments\":${one#* }")
  has "mcp: $name, handshake" '"isError":false' "$answer"
  everything+=$answer
done
has "mcp: the database answers" 'Shop' "$everything"
case "$everything" in *hunter2*) leaked=leaked ;; *) leaked=masked ;; esac
expect "mcp: no tool gives the secret" masked "$leaked"
has "mcp: unknown tool" '"code":-32602' "$(new tools/call "$(call config_nope '{}')" config_nope)"
has "mcp: invalid arguments" '"isError":true' "$(new tools/call "$(call config_get_entry '{"app":"shop"}')" config_get_entry)"
has "mcp: headers must match" '"code":-32020' "$(new tools/call "$(call config_list_scopes '{}')" config_get_entry)"
answer=$(new nope '')
has "mcp: unknown method" '"code":-32601' "$answer"
expect "mcp: unknown method is a 404" 404 "${answer##*$'\n'}"
has "mcp: unknown revision" '"code":-32022' "$(send "${auth[@]}" -H 'MCP-Protocol-Version: 1900-01-01' -H 'Mcp-Method: tools/list' -d "$(rpc tools/list "${meta/2026-07-28/1900-01-01}")")"
ping=$(rpc ping '')
expect "mcp: needs the token" 401 "$(status "${json[@]}" -d "$ping" "$url/mcp")"
expect "mcp: a wrong token" 401 "$(status -H 'Authorization: Bearer nope' "${json[@]}" -d "$ping" "$url/mcp")"
expect "mcp: another origin" 403 "$(status "${auth[@]}" "${json[@]}" -H 'Origin: http://evil.example' -d "$ping" "$url/mcp")"
entry='key secret masked value'
expect "rest: one entry" '{"key":"site.name","value":"Shop","secret":false' "$(get '/api/config/get_entry?app=shop&key=site.name' | cut -c1-49)"
secret=$(get '/api/config/get_entry?app=shop&key=db.password')
has "rest: a secret is masked" '"masked":true' "$secret"
expect "rest: a wrong argument" 400 "$(status "${auth[@]}" "$url/api/config/list_entries?app=shop&limit=many")"
expect "rest: an entry that is not there" 422 "$(status "${auth[@]}" "$url/api/config/get_entry?app=shop&key=nope")"
expect "rest: an unknown resource" 404 "$(status "${auth[@]}" "$url/api/config/nope")"
expect "rest: only GET" 405 "$(status "${auth[@]}" -X POST -d '{}' "$url/api/config/list_scopes")"
expect "rest: needs the token" 401 "$(status "$url/api/config/list_scopes")"
has "rest: describes itself" '"/api/config/list_entries"' "$(get /api/openapi.json)"
gql() { curl -s -m 5 "${auth[@]}" -d "{\"query\":\"$1\"}" "$url/graphql"; }
graph=$(gql "{ config { listEntries(app: \\\"shop\\\") { total items { ${entry} } } } }")
has "graphql: the entries" '{"key":"site.name","secret":false,"masked":false,"value":"Shop"}' "$graph"
has "graphql: a secret is masked" '{"key":"db.password","secret":true,"masked":true,"value":null}' "$graph"
has "graphql: a wrong field" 'Cannot query field' "$(gql '{ config { nope } }')"
expect "graphql: needs the token" 401 "$(status -d '{"query":"{ config { listScopes { scopes { app } } } }"}' "$url/graphql")"
has "graphql: the playground opens" 'GraphiQL' "$(curl -s -m 5 "$url/graphql")"
case "$secret$graph" in *hunter2*) leaked=leaked ;; *) leaked=masked ;; esac
expect "neither gives the secret" masked "$leaked"
expect "mcp: no GET" 405 "$(status "${auth[@]}" -H 'Accept: text/event-stream' "$url/mcp")"
expect "mcp: no DELETE" 405 "$(status "${auth[@]}" -X DELETE "$url/mcp")"
many=
for _ in $(seq 120); do many+=" $url/mcp"; done
expect "mcp: too many calls wait" 1 "$(curl -s -m 20 "${auth[@]}" "${json[@]}" -d "$ping" $many | grep -q 'too many calls' && echo 1)"
expect "the other routes do not" 200 "$(status "${auth[@]}" "$url/config/shop/production")"

stop
expect "it stops cleanly" 0 "$?"

start
expect "values survive a restart" '{"site.name":"Shop","site.size":3}' "$(get /config/shop/production)"
stop

ARTERY_KEY=another-try-key-0001 start
expect "a wrong key does not open it" 500 "$(status "${auth[@]}" "$url/config/shop/production")"
expect "and the log says why" 1 "$(grep -c 'ARTERY_KEY does not open the secret db.password' "$work/log")"
has "mcp: a failing tool says only that" 'the configuration could not be read' "$(old tools/call '"name":"config_list_entries","arguments":{"app":"shop"}')"
stop

if cat "$DATABASE"* | grep -qa hunter2; then secret=found; else secret=absent; fi
expect "the secret is not in the file" absent "$secret"
if cat "$DATABASE"* | grep -qa Shop; then plain=found; else plain=absent; fi
expect "ordinary values are" found "$plain"

rm -r "$work"
exit $failed
