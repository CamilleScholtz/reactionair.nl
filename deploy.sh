#!/bin/sh

# Parse command line arguments
PULL=0
INDEXNOW=1
SERVE=0
while [ $# -gt 0 ]; do
    case "$1" in
        -p|--pull)
            PULL=1
            shift
            ;;
        -n|--no-indexnow)
            INDEXNOW=0
            shift
            ;;
        -s|--serve)
            SERVE=1
            shift
            ;;
        *)
            echo "Unknown option: $1"
            echo "Usage: $0 [-p|--pull] [-n|--no-indexnow] [-s|--serve]"
            exit 1
            ;;
    esac
done

# Pull latest changes if requested
if [ "$PULL" -eq 1 ]; then
    git pull
fi

# Install dependencies
bun install

# Serve locally for dev work instead of deploying
if [ "$SERVE" -eq 1 ]; then
    cd "$(dirname "$0")" || exit 1
    hugo server
    exit 0
fi

# Set up trap to clean up build directory on interrupt
trap 'rm -rf "/www/reactionair.nl/build"' INT TERM

# Build Hugo site
hugo -s "/www/reactionair.nl" --cleanDestinationDir -d "/www/reactionair.nl/build"

# Generate search index before the swap, so public is replaced atomically
bunx pagefind --site "/www/reactionair.nl/build"

# Atomically replace public directory
if [ -d "/www/reactionair.nl/public" ]; then
    rm -rf "/www/reactionair.nl/public"
fi
mv "/www/reactionair.nl/build" "/www/reactionair.nl/public"

# Submit changed pages to IndexNow
if [ "$INDEXNOW" -eq 1 ]; then
    ./indexnow.sh || true
fi
