#!/usr/bin/env bash
# One-time setup for npm trusted publishing: tells npmjs.com, for each package
# in this repository, that its own publish workflow may publish it without a
# token. Run it once, signed in to npm as an owner of the packages:
#
#   npm install -g npm@latest   # `npm trust` needs npm 11.15 or newer
#   npm login                   # your account must have two-factor auth on
#   bash scripts/trust-publishers.sh
#
# npm asks for a two-factor code per package. A package that already has a
# trusted publisher reports an error and the script goes on to the next one.
# `npm trust list <package>` shows what is set. A new entry expires unless the
# package is published through it within two days, so run this shortly before
# a release, or re-run it for one package when its release comes up:
#
#   bash scripts/trust-publishers.sh spark-ssr
#
# When every package has published this way once, delete the NPM_TOKEN secret
# (repository Settings, Secrets and variables, Actions) and, per package on
# npmjs.com, set Settings, Publishing access to "Require two-factor
# authentication and disallow tokens".
set -u
cd "$(dirname "$0")/.."

only="${1:-}"
for wf in .github/workflows/publish-*.yml; do
  dir=$(grep -m1 -oE 'working-directory: packages/[A-Za-z0-9._-]+' "$wf" | cut -d' ' -f2)
  name=$(node -p "require('./$dir/package.json').name")
  [ -n "$only" ] && [ "$only" != "$name" ] && continue
  echo "── $name  ←  $(basename "$wf")"
  npm trust github "$name" --file "$(basename "$wf")" --repo wilkinnovo/spark-html --allow-publish --yes \
    || echo "   (not set: see the message above)"
done
