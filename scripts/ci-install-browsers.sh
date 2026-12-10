#!/usr/bin/env bash
# CI only: installs the Playwright browsers named as arguments (none = all), with their system
# libraries. A failed download or package fetch is retried, so that it does not fail a release,
# and the end of the failed attempt's output is written as a warning annotation: annotations
# can be read without signing in to GitHub, the job log cannot.
# INSTALL_CMD replaces the command (used to try this script).
set -u
attempts=4
log="${RUNNER_TEMP:-/tmp}/playwright-install.log"
for i in $(seq 1 "$attempts"); do
  if ${INSTALL_CMD:-npx playwright install --with-deps} "$@" >"$log" 2>&1; then
    tail -n 5 "$log"
    exit 0
  fi
  cat "$log"
  msg="$(tail -n 25 "$log" | tr -d '\r' | sed -e 's/%/%25/g' | awk '{ printf "%s%%0A", $0 }')"
  echo "::warning title=playwright install failed (attempt $i of $attempts)::$msg"
  [ "$i" -lt "$attempts" ] && sleep "$((i * 30 * ${INSTALL_PAUSE_SCALE:-1}))"
done
exit 1
