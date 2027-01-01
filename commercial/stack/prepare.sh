#!/usr/bin/env bash
# Public dependency acquisition only. Do not start any service on the host.
set -euo pipefail
umask 077
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted &&
   ${GITHUB_REPOSITORY:-} == TheHalfmoon/Postral && ${GITHUB_REF:-} == refs/heads/main &&
   ${GITHUB_EVENT_NAME:-} == workflow_dispatch && $(uname -m) == x86_64 ]]
lab=$(mktemp -d /tmp/postral-cloud.XXXXXXXX)
printf 'POSTRAL_STACK_DIR=%s\n' "$lab" >> "$GITHUB_ENV"
test -x "$(pg_config --bindir)/initdb"
schema=libraries/nestjs-libraries/src/database/prisma/schema.prisma
cmp "$schema" node_modules/.prisma/client/schema.prisma
DATABASE_URL=postgresql://127.0.0.1/unused node node_modules/prisma/build/index.js \
  migrate diff --from-empty --to-schema-datamodel "$schema" --script --output "$lab/schema.sql"
test -s "$lab/schema.sql"

# redis-tools pulls the shared libraries. Extract the server without service hooks.
sudo apt-get update -qq
sudo apt-get install -y --no-install-recommends redis-tools
# Chrome ships with the GitHub-hosted Ubuntu image. Use a disposable driver only.
test -x /opt/google/chrome/chrome
/opt/google/chrome/chrome --version
npm install --prefix "$lab" --ignore-scripts --no-fund --no-audit playwright-core@1.58.2
cd "$lab"
apt-get download redis-server redis-tools
dpkg-deb --extract redis-server_*.deb redis
dpkg-deb --extract redis-tools_*.deb redis
test -x redis/usr/bin/redis-server
redis/usr/bin/redis-server --version

# Pin the Temporal CLI release and require its published SHA-256 before extraction.
version=1.5.1
archive="temporal_cli_${version}_linux_amd64.tar.gz"
digest=ddc95e08b0b076efd4ea9733a3f488eb7d2be875f8834e616cd2a37358b4852d
curl -fsSL --retry 3 --retry-all-errors --retry-max-time 90 --connect-timeout 15 "https://github.com/temporalio/cli/releases/download/v$version/$archive" -o "$archive"
printf '%s  %s\n' "$digest" "$archive" | sha256sum --check -
tar -xzf "$archive" temporal
test -x temporal
echo "Temporal CLI $version $digest"
