#!/bin/sh
# usage: tools/balance-batch.sh <tag> <nseeds> [nights]  -> /workspace/df-release-bal/<tag>_<mode>_<seed>.json (8 in parallel)
cd "$(dirname "$0")/.." ; T=$1; N=$2; D=${3:-40}
for m in default max; do for s in $(seq 1 $N); do echo "$s $m"; done; done | xargs -P 8 -n 2 sh -c 'node tools/balance.mjs $0 '$D' $1 > /workspace/df-release-bal/'$T'_$1_$0.json'
