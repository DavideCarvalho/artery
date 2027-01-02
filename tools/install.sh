#!/bin/sh
# Install the `artery` command line: sh install.sh [version]
#
# Clones a release tag into a temporary folder, builds it and puts `artery` in
# ~/.artery/bin. With no version, the newest tag.
#
# Everything is inside functions and the last line calls them, so a download that
# stops half way, piped into `sh`, does nothing.

say() {
    printf '%s\n' "$*"
}

fail() {
    printf 'install: %s\n' "$*" >&2
    exit 1
}

need() {
    command -v "$1" >/dev/null 2>&1 || fail "\`$1\` is not on your PATH. $2"
}

# The newest release, as `v1.2.3`.
newest() {
    git ls-remote --tags --refs --sort=-v:refname "$1" 'v*' |
        sed -n 's|^.*refs/tags/\(v[0-9][0-9.]*\)$|\1|p' |
        head -n 1
}

# Whether Blood $1 cannot build an Artery that is worked on with Blood $2. Before 0.0.28 an older
# Blood could.
too_old() {
    [ -n "$2" ] && [ "$1" != "$2" ] &&
        [ "$(printf '%s\n' 0.0.28 "$2" | sort -V | head -n 1)" = 0.0.28 ] &&
        [ "$(printf '%s\n' "$1" "$2" | sort -V | head -n 1)" = "$1" ]
}

install_artery() {
    set -eu
    repository=https://github.com/DavideCarvalho/artery.git

    [ $# -le 1 ] || fail "usage: sh install.sh [version]"
    need git "Install Git first."
    need blood "Install Blood first: https://blood-lang.org"
    [ -n "${HOME:-}" ] || fail "HOME is not set"

    version=${1:-}
    if [ -z "$version" ]; then
        version=$(newest "$repository")
        [ -n "$version" ] || fail "found no release at $repository. Name one: sh install.sh 1.2.3"
    fi
    version=v${version#v}
    case $version in
        *[!v0-9A-Za-z.-]*) fail "\`$version\` is not a version" ;;
    esac

    work=$(mktemp -d) || fail "cannot make a temporary folder"
    trap 'rm -rf "$work"' EXIT
    trap 'exit 1' HUP INT TERM

    say "Getting Artery $version"
    git clone --quiet --depth 1 --branch "$version" "$repository" "$work/artery" ||
        fail "cannot clone the tag $version of $repository"
    [ -f "$work/artery/packages/artery-cli/package.blood" ] ||
        fail "$version has no command line; it came after that release"

    here=$(BLOOD_TOOLCHAIN=local blood --version 2>/dev/null | sed -n 's/^blood \([0-9.]*\).*/\1/p' | head -n 1)
    wanted=$(sed -n 's/^ *toolchain: "\([0-9.]*\)".*/\1/p' "$work/artery/workspace.blood" | head -n 1)
    if [ -n "$here" ] && too_old "$here" "$wanted"; then
        last=0.29.0
        [ "$(printf '%s\n' 0.0.28 "$here" | sort -V | head -n 1)" = 0.0.28 ] && last=0.32.0
        fail "Artery $version needs Blood $wanted, and this is $here. Run \`blood update\`, or install the last Artery for it: sh install.sh $last"
    fi

    say "Building (this takes a while)"
    # The repository pins the Blood it is worked on with. Build with the one that is here.
    export BLOOD_TOOLCHAIN=local
    # The repository's lock file names Blood packages that a new machine has not fetched yet.
    # A Blood other than the one it was locked with has its own packages: lock those instead.
    (cd "$work/artery" && { blood pkg fetch 2>/dev/null || blood pkg lock; } && blood build artery.cli.main --release -o "$work/artery-bin") ||
        fail "the build failed; the messages above say why"

    bin=$HOME/.artery/bin
    mkdir -p "$bin"
    # Move into place in one step: a running `artery` keeps its old file.
    cp "$work/artery-bin" "$bin/artery.new"
    chmod 755 "$bin/artery.new"
    mv -f "$bin/artery.new" "$bin/artery"

    say "Installed $bin/artery"
    say "Add it to your PATH:"
    say "  export PATH=\"\$HOME/.artery/bin:\$PATH\""
}

install_artery "$@"
