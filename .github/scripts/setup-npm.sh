#!/usr/bin/env bash
set -euo pipefail

# Node 26 bundles npm 11. Verify the npm 12 distribution before adding it to PATH.
version=12.2.3
sha512=a2f98d4517bbe89bdca7513a88e78f43a1fd66be1730eaea81f69e18d86d46f3f75d29762e8fdaf42d4de7f8d194b2ebb2a09e9bfa268067591e96796baca7d5
dir=$(mktemp -d "$RUNNER_TEMP/npm.XXXXXXXX")
cd "$dir"
curl --fail --silent --show-error --retry 3 "https://registry.npmjs.org/npm/-/npm-$version.tgz" -o npm.tgz
printf '%s  npm.tgz\n' "$sha512" | shasum -a 512 -c -
tar -xzf npm.tgz
mkdir bin
ln -s ../package/bin/npm-cli.js bin/npm
ln -s ../package/bin/npx-cli.js bin/npx
echo "$dir/bin" >> "$GITHUB_PATH"
