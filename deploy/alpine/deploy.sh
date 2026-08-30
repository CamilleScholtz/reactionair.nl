#!/bin/sh
# Alpine deploy for reactionair.nl (static Hugo site).
# Differences from deploy/freebsd/deploy.sh:
#   - hardcoded /www/reactionair.nl -> derived from this script's location
#   - pagefind is invoked via node_modules/.bin/pagefind instead of the
#     hardcoded @pagefind/freebsd-x64 path. That wrapper resolves the correct
#     platform binary; on Alpine bun install fetches @pagefind/linux-x64,
#     which is statically linked and runs fine on musl.

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
APP_DIR=$(cd "$SCRIPT_DIR/../.." && pwd)
cd "$APP_DIR"

PULL=0
INDEXNOW=1
while [ $# -gt 0 ]; do
    case "$1" in
        -p|--pull) PULL=1; shift ;;
        -n|--no-indexnow) INDEXNOW=0; shift ;;
        *) echo "Unknown option: $1"; echo "Usage: $0 [-p|--pull] [-n|--no-indexnow]"; exit 1 ;;
    esac
done

[ "$PULL" -eq 1 ] && git pull

bun install

trap 'rm -rf "$APP_DIR/build"' INT TERM

hugo -s "$APP_DIR" --cleanDestinationDir -d "$APP_DIR/build"

# Atomically replace the served directory.
if [ -d "$APP_DIR/public" ]; then
    rm -rf "$APP_DIR/public"
fi
mv "$APP_DIR/build" "$APP_DIR/public"

# Search index.
"$APP_DIR/node_modules/.bin/pagefind" --site "$APP_DIR/public"

if [ "$INDEXNOW" -eq 1 ]; then
    ./indexnow.sh || true
fi
