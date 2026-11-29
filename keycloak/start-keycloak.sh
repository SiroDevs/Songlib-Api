#!/bin/sh
set -eu

exec /opt/keycloak/bin/kc.sh start --optimized --http-port="${PORT:-8080}" --import-realm
