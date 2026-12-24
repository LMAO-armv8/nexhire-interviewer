#!/usr/bin/env bash
# Runs the test stack inside WSL. index.mjs calls this on Windows.
# The first run installs Node and PostgreSQL into ~/.cache/ai-interview, without
# root access. Delete that folder to undo it.
set -euo pipefail

NODE_VERSION=v24.24.0
PG_VERSION=17.12.0-beta.19
TOOLS=$HOME/.cache/ai-interview
PG_BIN=$TOOLS/pg/node_modules/@embedded-postgres/linux-x64/native/bin

if [ "$("$TOOLS/node/bin/node" --version 2>/dev/null)" != "$NODE_VERSION" ]; then
  tgz=node-$NODE_VERSION-linux-x64.tar.gz
  tmp=$(mktemp -d)
  curl -fsSL -o "$tmp/$tgz" "https://nodejs.org/dist/$NODE_VERSION/$tgz"
  curl -fsSL "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt" | grep " $tgz\$" | (cd "$tmp" && sha256sum -c --quiet -)
  rm -rf "$TOOLS/node"
  mkdir -p "$TOOLS/node"
  tar xzf "$tmp/$tgz" -C "$TOOLS/node" --strip-components=1
  rm -rf "$tmp"
fi
export PATH=$TOOLS/node/bin:$PATH

if [ ! -x "$PG_BIN/postgres" ]; then
  mkdir -p "$TOOLS/pg"
  npm install --silent --no-fund --no-audit --prefix "$TOOLS/pg" "@embedded-postgres/linux-x64@$PG_VERSION"
fi
export PG_BIN STACK_STOP_ON_STDIN_END=1
exec node tools/test-stack/index.mjs
