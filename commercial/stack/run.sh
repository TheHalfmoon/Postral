#!/usr/bin/env bash
# The unshared PID namespace kills surviving descendants on success, failure or timeout.
set -euo pipefail
umask 077
lab=${POSTRAL_STACK_DIR:?}
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted &&
   ${GITHUB_REPOSITORY:-} == TheHalfmoon/Postral && ${GITHUB_REF:-} == refs/heads/main &&
   ${GITHUB_EVENT_NAME:-} == workflow_dispatch && ${GITHUB_WORKSPACE:-} == "$PWD" &&
   $lab =~ ^/tmp/postral-cloud\.[a-zA-Z0-9]{8}$ && -O $lab && ! -L $lab &&
   $(realpath "$lab") == "$lab" && -s $lab/schema.sql && $EUID != 0 ]]
trap 'rm -rf -- "$lab"' EXIT
for dir in . apps/{backend,frontend,orchestrator} libraries/nestjs-libraries/src/database/prisma; do
  for file in .env .env.local .env.production .env.production.local; do
    test ! -e "$dir/$file"
  done
done
echo "CW02 | retained application | revision $GITHUB_SHA"
driver=commercial/stack/check.py
if [[ ${1:-} == paired ]]; then
  driver="$RUNNER_TEMP/p05/paired.py"
fi
runtime_path="$(dirname "$(command -v node)")":$(pg_config --bindir):/usr/bin:/bin
# No repository command runs as root. Pass no runner tokens, credentials or ambient app settings.
sudo -n /usr/bin/unshare --net --pid --fork --kill-child=KILL --mount-proc \
  /bin/bash -ceu '
    /usr/sbin/ip link set lo up
    exec /usr/bin/setpriv --reuid="$1" --regid="$2" --clear-groups --no-new-privs \
      /usr/bin/env -i PATH="$3" HOME="$4" TMPDIR="$4" LANG=C.UTF-8 TZ=UTC \
      /usr/bin/python3 -B -u "$5"
  ' -- "$(id -u)" "$(id -g)" "$runtime_path" "$lab" "$driver"

if [[ $# == 0 ]]; then
  mkdir "$RUNNER_TEMP/customer-views"
  for image in "$lab"/views/{en,ar}-{375,1366}-{home,pricing,onboarding,workspace,approval,history,offer,conflict}.png; do
    test -s "$image" && test ! -L "$image" || exit 1
    cp -- "$image" "$RUNNER_TEMP/customer-views/"
  done
fi
