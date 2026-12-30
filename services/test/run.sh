#!/bin/sh
# Build the test image from the current code and run jest in it. Extra arguments go to jest:
#   sh services/test/run.sh                      the whole suite
#   sh services/test/run.sh graphql/lessons      only tests whose path matches
set -e
cd "$(dirname "$0")/../.."
docker build -q -f services/test/Dockerfile -t isle-courseware-test:local . >/dev/null
docker run --rm isle-courseware-test:local pnpm test "$@"
