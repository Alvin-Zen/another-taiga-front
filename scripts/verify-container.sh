#!/usr/bin/env bash
set -euo pipefail

IMAGE_TAG="${1:-another-taiga-front:us4-test}"
TMP_DIR="$(mktemp -d)"
CONTAINER_IDS=()

cleanup() {
  for cid in "${CONTAINER_IDS[@]:-}"; do
    docker rm -f "$cid" >/dev/null 2>&1 || true
  done
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

wait_for_http() {
  local port="$1"
  for _ in $(seq 1 30); do
    if curl -sSf "http://127.0.0.1:${port}/" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.2
  done
  echo "Timed out waiting for container on port ${port}" >&2
  return 1
}

echo "[1/5] Checking rootless UID 101..."
ID_OUT="$(docker run --rm --entrypoint id "$IMAGE_TAG")"
echo "  $ID_OUT"
echo "$ID_OUT" | grep -q 'uid=101(nginx)'

echo "[2/5] Checking Mode B (TAIGA_* envsubst) + Nginx headers..."
CID_ENV="$(docker run -d -p 0:8080 \
  -e TAIGA_API_URL="https://api.test.local/api/v1/" \
  -e TAIGA_EVENTS_URL="wss://events.test.local/events" \
  -e TAIGA_EVENTS_MAX_MISSED_HEARTBEATS="7" \
  -e TAIGA_EVENTS_HEARTBEAT_INTERVAL_TIME="45000" \
  -e TAIGA_EVENTS_RECONNECT_TRY_INTERVAL="5000" \
  -e TAIGA_DEFAULT_LANGUAGE="zh-hans" \
  -e TAIGA_PUBLIC_REGISTER_ENABLED="true" \
  -e TAIGA_ENABLE_LDAP="true" \
  -e TAIGA_ENABLE_OAUTH="true" \
  -e TAIGA_MAX_UPLOAD_FILE_SIZE="20971520" \
  "$IMAGE_TAG")"
CONTAINER_IDS+=("$CID_ENV")
PORT_ENV="$(docker port "$CID_ENV" 8080/tcp | head -n1 | awk -F: '{print $NF}')"
wait_for_http "$PORT_ENV"

CONF_HEADERS="$(curl -sSD "$TMP_DIR/conf.headers" "http://127.0.0.1:${PORT_ENV}/conf.json")"
grep -qi '^content-type: application/json' "$TMP_DIR/conf.headers"
grep -qi '^cache-control: no-store, no-cache, must-revalidate' "$TMP_DIR/conf.headers"
echo "$CONF_HEADERS" | grep -q '"api": "https://api.test.local/api/v1/"'
echo "$CONF_HEADERS" | grep -q '"eventsUrl": "wss://events.test.local/events"'
echo "$CONF_HEADERS" | grep -q '"loginFormType": "ldap"'
echo "$CONF_HEADERS" | grep -q '"maxUploadFileSize": 20971520'
echo "$CONF_HEADERS" | grep -q '"enableGithubAuth": true'

SPA_STATUS="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PORT_ENV}/project/demo/kanban")"
test "$SPA_STATUS" = "200"

ASSET_PATH="$(curl -s "http://127.0.0.1:${PORT_ENV}/" | grep -oE '/assets/[^"]+\.js' | head -n1)"
test -n "$ASSET_PATH"
curl -sSD "$TMP_DIR/asset.headers" -o /dev/null "http://127.0.0.1:${PORT_ENV}${ASSET_PATH}"
grep -qi '^cache-control: public, max-age=31536000, immutable' "$TMP_DIR/asset.headers"

echo "[3/5] Checking missing /conf.json returns HTTP 404 (never 200 text/html)..."
docker exec "$CID_ENV" rm -f /usr/share/nginx/html/conf.json
MISSING_STATUS="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PORT_ENV}/conf.json")"
test "$MISSING_STATUS" = "404"
echo "  Verified: missing /conf.json returned HTTP $MISSING_STATUS"

echo "[4/5] Checking Mode A (bind-mount :ro under --read-only rootfs)..."
cat > "$TMP_DIR/mounted-conf.json" <<'EOF'
{
  "api": "https://mounted.example.com/api/v1/",
  "eventsUrl": null,
  "defaultLanguage": "fr",
  "publicRegisterEnabled": false,
  "loginFormType": "normal"
}
EOF
chmod 0644 "$TMP_DIR/mounted-conf.json"

CID_MOUNT="$(docker run -d -p 0:8080 \
  --read-only \
  --tmpfs /tmp:rw,mode=1777 \
  --tmpfs /var/cache/nginx:rw,uid=101,gid=101 \
  -e TAIGA_API_URL="https://should-be-ignored.example.com/api/v1/" \
  -v "$TMP_DIR/mounted-conf.json:/usr/share/nginx/html/conf.json:ro" \
  "$IMAGE_TAG")"
CONTAINER_IDS+=("$CID_MOUNT")
PORT_MOUNT="$(docker port "$CID_MOUNT" 8080/tcp | head -n1 | awk -F: '{print $NF}')"
wait_for_http "$PORT_MOUNT"

MOUNTED_BODY="$(curl -sS "http://127.0.0.1:${PORT_MOUNT}/conf.json")"
echo "$MOUNTED_BODY" | grep -q '"api": "https://mounted.example.com/api/v1/"'
if echo "$MOUNTED_BODY" | grep -q 'should-be-ignored'; then
  echo "ERROR: envsubst overwrote bind-mounted conf.json!" >&2
  exit 1
fi
echo "  Verified: bind-mount took precedence under --read-only rootfs"

echo "[5/6] Checking default envsubst mode (no TAIGA_* env vars)..."
CID_DEF="$(docker run -d -p 0:8080 "$IMAGE_TAG")"
CONTAINER_IDS+=("$CID_DEF")
PORT_DEF="$(docker port "$CID_DEF" 8080/tcp | head -n1 | awk -F: '{print $NF}')"
wait_for_http "$PORT_DEF"
DEF_BODY="$(curl -sS "http://127.0.0.1:${PORT_DEF}/conf.json")"
node -e "const d = JSON.parse(process.argv[1]); if (d.api !== '/api/v1/' || d.eventsUrl !== null || d.legacyUrl !== null || d.maxUploadFileSize !== null) process.exit(1);" "$DEF_BODY"
echo "  Verified: default envsubst produced valid JSON"

echo "[6/6] Checking upstream taiga-docker env compatibility (TAIGA_URL + TAIGA_WEBSOCKETS_URL + CRLF/slash hygiene)..."
CR="$(printf '\r')"
CID_UPSTREAM="$(docker run -d -p 0:8080 \
  -e TAIGA_URL="https://project.will-will.win///${CR}" \
  -e TAIGA_WEBSOCKETS_URL="wss://project.will-will.win//${CR}" \
  -e TAIGA_SUBPATH="/${CR}" \
  -e TAIGA_LOGIN_FORM_TYPE="LDAP${CR}" \
  -e TAIGA_LEGACY_URL="https://legacy.example.com${CR}" \
  "$IMAGE_TAG")"
CONTAINER_IDS+=("$CID_UPSTREAM")
PORT_UPSTREAM="$(docker port "$CID_UPSTREAM" 8080/tcp | head -n1 | awk -F: '{print $NF}')"
wait_for_http "$PORT_UPSTREAM"
UPSTREAM_BODY="$(curl -sS "http://127.0.0.1:${PORT_UPSTREAM}/conf.json")"
node -e "const d = JSON.parse(process.argv[1]); if (d.api !== 'https://project.will-will.win/api/v1/' || d.eventsUrl !== 'wss://project.will-will.win/events' || d.loginFormType !== 'ldap' || d.legacyUrl !== 'https://legacy.example.com') process.exit(1);" "$UPSTREAM_BODY"
echo "  Verified: upstream taiga-docker TAIGA_URL / TAIGA_WEBSOCKETS_URL / TAIGA_LEGACY_URL / CRLF rendered cleanly"

echo "ALL CONTAINER INTEGRATION CHECKS PASSED"
