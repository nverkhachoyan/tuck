#!/bin/sh
# Builds the iOS development build on a Mac from this machine's working tree,
# then opens it on the Mac's booted simulator against this machine's Metro.
#
# - TUCK_MAC: the Mac's SSH host (required).
# - TUCK_MAC_DIR: the Mac's clone, relative to its home (default Dev/tuck).
# - RCT_METRO_PORT: this machine's Metro port (default 8081).
# - Arguments go to `expo run:ios`, such as `--device <udid>`.
#
# The working tree, uncommitted files included, travels as a commit on no branch.
# The Mac's clone is left on that commit: `git switch main` there puts it back.
set -eu

mac=${TUCK_MAC:?set TUCK_MAC to the Mac SSH host}
dir=${TUCK_MAC_DIR:-Dev/tuck}
metro="http://$(hostname):${RCT_METRO_PORT:-8081}"

changes=$(ssh "$mac" "git -C $dir status --porcelain")
if [ -n "$changes" ]; then
	printf '%s has uncommitted changes in %s, so nothing was built:\n%s\n' "$mac" "$dir" "$changes" >&2
	exit 1
fi

index=$(mktemp)
trap 'rm -f "$index"' EXIT
cp "$(git rev-parse --git-path index)" "$index"
GIT_INDEX_FILE=$index git add -A
commit=$(git commit-tree "$(GIT_INDEX_FILE=$index git write-tree)" -p HEAD -m "Remote iOS build")
git push --quiet --force --no-verify "$mac:$dir" "$commit:refs/remote-build/head"

ssh "$mac" "zsh -lc 'cd $dir && git checkout --quiet --detach $commit && pnpm install --frozen-lockfile && cd apps/tuck && LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 pnpm expo run:ios --no-bundler $*'"

# `run:ios --no-bundler` opens the app against the Mac's own port 8081.
url="exp+tuck://expo-development-client/?url=$(printf %s "$metro" | sed 's/:/%3A/g; s|/|%2F|g')"
ssh "$mac" "xcrun simctl openurl booted '$url'" || true
