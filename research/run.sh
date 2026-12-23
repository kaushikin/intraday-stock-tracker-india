#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
export MPLCONFIGDIR="$PWD/../nd-private/mpl"
export OMP_NUM_THREADS=1
export MLFLOW_DISABLE_AGENT_HINT=1
case "$1" in morning|close) ;; *) exit 2;; esac
node research/collect.cjs "$1" || { rc=$?; if [ "$rc" = 42 ]; then exit 0; fi; exit "$rc"; }
DYLD_LIBRARY_PATH="$PWD/../research-venv/lib/python3.12/site-packages/sklearn/.dylibs" ../research-venv/bin/python research/desk.py "$1"
node research/collect.cjs upload
