#!/bin/sh
# Publishes dist/ to the gh-pages branch. Runs the full tests first.
set -e
npm test && npm run build && npm run play
commit=$(git rev-parse --short HEAD)
url=$(git remote get-url origin)
touch dist/.nojekyll
out=$(mktemp -d)
cp -R dist/. "$out"
cd "$out"
git init -q -b gh-pages
git config user.name "$1"; git config user.email "$2"
git add -A && git commit -qm "Publish $commit"
git push -qf "$url" gh-pages
