#!/usr/bin/env bash
# Compila el motor a WebAssembly y lo copia a public/chipgrid.wasm.
set -euo pipefail
cd "$(dirname "$0")/.."
cargo build -p chipgrid-engine-wasm --target wasm32-unknown-unknown --release
mkdir -p public
cp target/wasm32-unknown-unknown/release/chipgrid_engine_wasm.wasm public/chipgrid.wasm
