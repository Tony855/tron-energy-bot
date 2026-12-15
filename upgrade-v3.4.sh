#!/usr/bin/env bash
# Backward-compatible alias; the canonical existing-install entrypoint is upgrade-v3.5.sh.
set -Eeuo pipefail
SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
exec bash "$SCRIPT_DIR/upgrade-v3.5.sh" "$@"
