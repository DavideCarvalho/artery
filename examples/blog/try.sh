#!/bin/bash
# Builds the blog, calls every route over HTTP, restarts it and checks what stayed.
# Usage: examples/blog/try.sh   (from the workspace root)
set -u
work=$(mktemp -d)
binary=$work/blog
export BLOG_TOKEN=pat_local_try_author_0001 BLOG_GUEST_TOKEN=pat_local_try_guest_00001
export DATABASE=$work/blog.db PORT=0
failed=0
pid=

expect() { # name, wanted, got
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: wanted [$2], got [$3]"; failed=1; fi
}
has() { # name, wanted part, got
  if [[ "$3" == *"$2"* ]]; then echo "ok    $1"; else echo "FAIL  $1: no [$2] in [$3]"; failed=1; fi
}
start() {
  "$binary" 2>"$work/log" &
  pid=$!
  for _ in $(seq 100); do
    url=$(grep -o 'http://[0-9.:]*' "$work/log") && return
    sleep 0.1
  done
  cat "$work/log"; exit 1
}
stop() {
  [ -n "$pid" ] || return 0
  kill -TERM "$pid" 2>/dev/null
  wait "$pid"
  local code=$?
  pid=
  return $code
}
trap 'stop; rm -rf "$work"' EXIT
ada=(-H "Authorization: Bearer $BLOG_TOKEN")
gus=(-H "Authorization: Bearer $BLOG_GUEST_TOKEN")
json=(-H "Content-Type: application/json")
req() { curl -s -m 5 "${json[@]}" "$@"; }
status() { curl -s -m 5 "${json[@]}" -o /dev/null -w '%{http_code}' "$@"; }
header() { # name, curl arguments
  local name=$1; shift
  curl -s -m 5 "${json[@]}" -D - -o /dev/null "$@" | tr -d '\r' | sed -n "s/^$name: //Ip"
}

blood build artery.examples.blog.main -o "$binary" || exit 1

start
expect "health" ok "$(req "$url/health")"

# Reading
expect "the list is computed" miss "$(header x-cache "$url/posts")"
expect "then cached" hit "$(header x-cache "$url/posts")"
has "newest first, five to a page" '"page":1,"last_page":2,"total":6' "$(req "$url/posts")"
has "with author, tags and comment count" '{"slug":"demo-post-1","title":"Demo post 1","author":"Ada","tags":["blood"],"comments":1}' "$(req "$url/posts?page=2")"
has "filtered by tag" '"total":3' "$(req "$url/posts?tag=artery")"
has "a page past the end is empty" '"data":[]' "$(req "$url/posts?page=9")"
expect "a page that is not a number" 422 "$(status "$url/posts?page=x")"
has "one post with its comments" '"comments":[{"author":"Gus","body":"Nice start."}]' "$(req "$url/posts/demo-post-1")"
expect "no such post" 404 "$(status "$url/posts/nothing")"

# Writing
post='{"title":"Hello, Blood!","body":"First words.","tags":["Blood","news"]}'
expect "writing needs a token" 401 "$(status -X POST -d "$post" "$url/posts")"
expect "a wrong token is refused" 401 "$(status -H 'Authorization: Bearer pat_nobody_token_0001' -X POST -d "$post" "$url/posts")"
expect "a body that is not JSON" 400 "$(status "${ada[@]}" -X POST -d '{' "$url/posts")"
expect "everything wrong is told at once" '{"errors":[{"in":"body","field":"title","rule":"min","message":"must have at least 3 characters"},{"in":"body","field":"body","rule":"required","message":"is required"},{"in":"body","field":"tags[1]","rule":"type","message":"must be text"}]}' "$(req "${ada[@]}" -X POST -d '{"title":" no ","tags":["a",1]}' "$url/posts")"
expect "a body of another type" 415 "$(curl -s -m 5 -o /dev/null -w "%{http_code}" "${ada[@]}" -H "Content-Type: text/plain" -d "$post" "$url/posts")"
expect "a hostile query string" 200 "$(status -g "$url/posts?a[99999999999999999999999]=1")"
expect "a bad tag" 422 "$(status "${ada[@]}" -X POST -d '{"title":"Half written","body":"x","tags":["!!"]}' "$url/posts")"
expect "leaves no post behind" 404 "$(status "$url/posts/half-written")"
trace=4bf92f3577b34da6a3ce929d0e0e4736
created=$(req -D "$work/headers" "${ada[@]}" -H "traceparent: 00-$trace-00f067aa0ba902b7-01" -X POST -d "$post" "$url/posts")
has "a post is created" '"slug":"hello-blood"' "$created"
has "with its tags" '"tags":["blood","news"]' "$created"
has "and says where it is" 'location: /posts/hello-blood' "$(tr -d '\r' <"$work/headers")"
spans=$(req "${ada[@]}" "$url/traces/$trace")
has "the trace has the request" '"http:matched"' "$spans"
has "and what the ORM did" '"orm:created"' "$spans"
has "and the tag links" '"orm:attached"' "$spans"
expect "traces need a token" 401 "$(status "$url/traces/$trace")"
expect "the write cleared the cache" miss "$(header x-cache "$url/posts")"
expect "the same title again" 409 "$(status "${ada[@]}" -X POST -d "$post" "$url/posts")"

edit='{"title":"Hello again","body":"Edited.","tags":["news"]}'
expect "somebody else may not edit" 403 "$(status "${gus[@]}" -X PUT -d "$edit" "$url/posts/hello-blood")"
updated=$(req "${ada[@]}" -X PUT -d "$edit" "$url/posts/hello-blood")
has "the author may, and the slug stays" '"slug":"hello-blood","title":"Hello again"' "$updated"
has "tags are replaced" '"tags":["news"]' "$updated"
expect "editing nothing" 404 "$(status "${ada[@]}" -X PUT -d "$edit" "$url/posts/nothing")"

# Comments
comment() { status "${gus[@]}" -X POST -d '{"body":"Good one."}' "$url/posts/hello-blood/comments"; }
expect "a comment needs a token" 401 "$(status -X POST -d '{"body":"x"}' "$url/posts/hello-blood/comments")"
expect "an empty comment" 422 "$(status "${gus[@]}" -X POST -d '{"body":" "}' "$url/posts/hello-blood/comments")"
expect "a comment is added" 201 "$(comment)"
expect "and another" 201 "$(comment)"
expect "and a third" 201 "$(comment)"
expect "the fourth in a minute waits" 429 "$(comment)"
wait_for=$(header retry-after "${gus[@]}" -X POST -d '{"body":"x"}' "$url/posts/hello-blood/comments")
expect "and is told how long" 1 "$(grep -cxE '[1-9]|[1-5][0-9]|60' <<<"$wait_for")"
has "the list counts them" '"slug":"hello-blood","title":"Hello again","author":"Ada","tags":["news"],"comments":3' "$(req "$url/posts")"

# Soft delete
expect "somebody else may not delete" 403 "$(status "${gus[@]}" -X DELETE "$url/posts/hello-blood")"
expect "the author deletes" 204 "$(status "${ada[@]}" -X DELETE "$url/posts/hello-blood")"
expect "it is gone" 404 "$(status "$url/posts/hello-blood")"
has "and out of the list" '"total":6' "$(req "$url/posts")"
expect "its slug stays taken" 409 "$(status "${ada[@]}" -X POST -d "$post" "$url/posts")"
expect "somebody else may not restore" 403 "$(status "${gus[@]}" -X POST "$url/posts/hello-blood/restore")"
expect "the author restores it" 200 "$(status "${ada[@]}" -X POST "$url/posts/hello-blood/restore")"
expect "only once" 404 "$(status "${ada[@]}" -X POST "$url/posts/hello-blood/restore")"

# Drafts
draft='{"title":"Not yet","body":"Soon.","published":false}'
expect "a draft is saved" 201 "$(status "${ada[@]}" -X POST -d "$draft" "$url/posts")"
expect "nobody else sees it" 404 "$(status "${gus[@]}" "$url/posts/not-yet")"
expect "its author does" 200 "$(status "${ada[@]}" "$url/posts/not-yet")"

# Documentation
has "the docs page opens" 'api-reference' "$(req "$url/docs")"
document=$(req "$url/openapi.json")
has "every route is described" '"operationId":"posts.add_comment"' "$document"
has "with its rules" '"maxLength":120' "$document"
has "and what it needs" '"security":[{"token":[]}]' "$document"

# GraphQL
gql() { local q=$1; shift; req "$@" -X POST -d "{\"query\":\"$q\"}" "$url/graphql"; }
has "graphql lists with authors, tags and comments" '{"title":"Hello again","author":{"name":"Ada"},"tags":["news"],"comments":[{"body":' "$(gql '{ posts { data { title author { name } tags comments { body } } } }')"
expect "graphql finds one" '{"data":{"post":{"slug":"hello-blood"}}}' "$(gql '{ post(slug: \"hello-blood\") { slug } }')"
expect "a draft is no post to others" '{"data":{"post":null}}' "$(gql '{ post(slug: \"not-yet\") { slug } }')"
expect "but it is to its author" '{"data":{"post":{"slug":"not-yet"}}}' "$(gql '{ post(slug: \"not-yet\") { slug } }' "${ada[@]}")"
write='mutation { writePost(input: { title: \"From GraphQL\", body: \"Hi.\", tags: [\"news\"] }) { slug tags author { name } } }'
has "writing needs a token" 'UNAUTHENTICATED' "$(gql "$write")"
expect "and then works" '{"data":{"writePost":{"slug":"from-graphql","tags":["news"],"author":{"name":"Ada"}}}}' "$(gql "$write" "${ada[@]}")"
has "twice is a conflict" 'CONFLICT' "$(gql "$write" "${ada[@]}")"
has "the list knows the new post" 'from-graphql' "$(req "$url/posts")"
has "a field that does not exist" 'Cannot query field' "$(gql '{ posts { nope } }')"
has "the playground opens" 'GraphiQL.createFetcher' "$(req "$url/graphql")"
expect "a body that is not GraphQL" 400 "$(status -X POST -d 'x' "$url/graphql")"

# The dashboard
has "the dashboard opens" '<title>Telescope' "$(req "$url/telescope")"
seen=$(req "$url/telescope/api/entries?type=request&q=graphql&limit=1")
has "it lists requests" '"title":"/graphql"' "$seen"
has "it counts by route" '"route":"POST /posts/:slug/comments"' "$(req "$url/telescope/api/summary")"
has "but not its own" '"rows":[]' "$(req "$url/telescope/api/entries?type=request&q=telescope")"
expect "not through a proxy" 403 "$(status -H 'X-Forwarded-For: 203.0.113.9' "$url/telescope/api/entries")"
expect "nor under another name" 403 "$(status -H 'Host: blog.example' "$url/telescope/api/entries")"
expect "clearing needs the dashboard's header" 403 "$(status -X POST "$url/telescope/api/clear")"

expect "an unknown route" '{"errors":[{"message":"not found"}]}' "$(req "$url/nope")"
expect "a method the route does not take" 405 "$(status -X PATCH "$url/posts")"
stop
expect "it stops cleanly" 0 "$?"

unset BLOG_GUEST_TOKEN
start
has "posts survive a restart" '"total":8' "$(req "$url/posts")"
has "comments too" '"body":"Good one."' "$(req "$url/posts/hello-blood")"
expect "a token left out stops working" 401 "$(status "${gus[@]}" -X DELETE "$url/posts/hello-blood")"
if cat "$DATABASE"* | grep -qa "$BLOG_TOKEN"; then kept=found; else kept=absent; fi
expect "the token is not in the file" absent "$kept"
sqlite=$(command -v sqlite3 || true)
if [ -n "$sqlite" ]; then
  "$sqlite" "$DATABASE" 'DROP TABLE post_tags'
  expect "a broken database says nothing to the caller" '{"errors":[{"message":"something went wrong"}]}' "$(req "$url/posts?page=2")"
  has "and the log says why" 'blog: the database failed' "$(cat "$work/log")"
else
  echo "skip  the 500 answer: no sqlite3 here (the tests cover it)"
fi
stop

exit $failed
