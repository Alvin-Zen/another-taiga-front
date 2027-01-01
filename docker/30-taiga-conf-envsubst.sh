#!/bin/sh
set -eu

CONF_PATH="${TAIGA_CONF_PATH:-/usr/share/nginx/html/conf.json}"
TEMPLATE_PATH="${TAIGA_CONF_TEMPLATE_PATH:-/etc/taiga/conf.json.template}"

# Mode A: Skip overwrite whenever an operator bind-mounts or pre-supplies conf.json
if [ -f "$CONF_PATH" ]; then
  echo "[taiga-conf] Existing $CONF_PATH detected (bind-mount or pre-seeded). Skipping envsubst."
  exit 0
fi

strip_cr() {
  printf '%s' "$1" | tr -d '\r'
}

# Escape backslashes, double quotes, tabs, and newlines (after stripping CR)
json_escape() {
  strip_cr "$1" | awk '
    BEGIN { first = 1 }
    {
      gsub(/\\/, "\\\\")
      gsub(/"/, "\\\"")
      gsub(/\t/, "\\t")
      if (!first) printf "\\n"
      printf "%s", $0
      first = 0
    }
  '
}

strip_trailing_slashes() {
  strip_cr "$1" | sed 's|/*$||'
}

normalize_bool() {
  clean_val="$(strip_cr "${1:-}")"
  case "$clean_val" in
    true|TRUE|1|yes|YES) printf 'true' ;;
    false|FALSE|0|no|NO|"") printf 'false' ;;
    *)
      echo "[taiga-conf] Invalid boolean value: $clean_val" >&2
      exit 1
      ;;
  esac
}

normalize_pos_int() {
  val="$(strip_cr "${1:-}")"
  default_val="$2"
  if [ -z "$val" ]; then
    printf '%s' "$default_val"
    return
  fi
  case "$val" in
    *[!0-9]*|0)
      echo "[taiga-conf] Invalid positive integer value: $val" >&2
      exit 1
      ;;
    *)
      printf '%s' "$val"
      ;;
  esac
}

normalize_subpath() {
  sp="$(strip_trailing_slashes "${1:-}")"
  if [ -z "$sp" ] || [ "$sp" = "/" ]; then
    printf ''
  else
    case "$sp" in
      /*) printf '%s' "$sp" ;;
      *) printf '/%s' "$sp" ;;
    esac
  fi
}

NORMALIZED_SUBPATH="$(normalize_subpath "${TAIGA_SUBPATH:-}")"

# Support both TAIGA_API_URL and upstream taiga-docker TAIGA_URL + TAIGA_SUBPATH
RAW_API_URL="$(strip_cr "${TAIGA_API_URL:-}")"
RAW_TAIGA_URL="$(strip_trailing_slashes "${TAIGA_URL:-}")"
if [ -n "$RAW_API_URL" ]; then
  RESOLVED_API_URL="$RAW_API_URL"
elif [ -n "$RAW_TAIGA_URL" ]; then
  RESOLVED_API_URL="${RAW_TAIGA_URL}${NORMALIZED_SUBPATH}/api/v1/"
else
  RESOLVED_API_URL="${NORMALIZED_SUBPATH}/api/v1/"
fi
TAIGA_API_URL="$(json_escape "$RESOLVED_API_URL")"

# Support both TAIGA_EVENTS_URL and upstream taiga-docker TAIGA_WEBSOCKETS_URL + TAIGA_SUBPATH
RAW_EVENTS_URL="$(strip_cr "${TAIGA_EVENTS_URL:-}")"
RAW_WS_URL="$(strip_trailing_slashes "${TAIGA_WEBSOCKETS_URL:-}")"
if [ "$RAW_EVENTS_URL" = "null" ]; then
  TAIGA_EVENTS_URL="null"
elif [ -n "$RAW_EVENTS_URL" ]; then
  TAIGA_EVENTS_URL="\"$(json_escape "$RAW_EVENTS_URL")\""
elif [ -n "$RAW_WS_URL" ]; then
  TAIGA_EVENTS_URL="\"$(json_escape "${RAW_WS_URL}${NORMALIZED_SUBPATH}/events")\""
else
  TAIGA_EVENTS_URL="null"
fi

RAW_LEGACY_URL="$(strip_cr "${TAIGA_LEGACY_URL:-}")"
if [ -z "$RAW_LEGACY_URL" ] || [ "$RAW_LEGACY_URL" = "null" ]; then
  TAIGA_LEGACY_URL="null"
else
  TAIGA_LEGACY_URL="\"$(json_escape "$RAW_LEGACY_URL")\""
fi

TAIGA_EVENTS_MAX_MISSED_HEARTBEATS="$(normalize_pos_int "${TAIGA_EVENTS_MAX_MISSED_HEARTBEATS:-}" "5")"
TAIGA_EVENTS_HEARTBEAT_INTERVAL_TIME="$(normalize_pos_int "${TAIGA_EVENTS_HEARTBEAT_INTERVAL_TIME:-}" "60000")"
TAIGA_EVENTS_RECONNECT_TRY_INTERVAL="$(normalize_pos_int "${TAIGA_EVENTS_RECONNECT_TRY_INTERVAL:-}" "10000")"
TAIGA_DEFAULT_LANGUAGE="$(json_escape "${TAIGA_DEFAULT_LANGUAGE:-en}")"
TAIGA_PUBLIC_REGISTER_ENABLED="$(normalize_bool "${TAIGA_PUBLIC_REGISTER_ENABLED:-false}")"
TAIGA_ENABLE_LDAP="$(normalize_bool "${TAIGA_ENABLE_LDAP:-false}")"
TAIGA_ENABLE_OAUTH="$(normalize_bool "${TAIGA_ENABLE_OAUTH:-false}")"

RAW_LOGIN_TYPE="$(strip_cr "${TAIGA_LOGIN_FORM_TYPE:-}" | tr '[:upper:]' '[:lower:]')"
if [ -n "$RAW_LOGIN_TYPE" ]; then
  case "$RAW_LOGIN_TYPE" in
    normal|ldap)
      TAIGA_LOGIN_FORM_TYPE="$RAW_LOGIN_TYPE"
      ;;
    *)
      echo "[taiga-conf] Invalid TAIGA_LOGIN_FORM_TYPE '$RAW_LOGIN_TYPE' (expected normal or ldap)" >&2
      exit 1
      ;;
  esac
elif [ "$TAIGA_ENABLE_LDAP" = "true" ]; then
  TAIGA_LOGIN_FORM_TYPE="ldap"
else
  TAIGA_LOGIN_FORM_TYPE="normal"
fi

RAW_MAX_UPLOAD="$(strip_cr "${TAIGA_MAX_UPLOAD_FILE_SIZE:-}")"
if [ -z "$RAW_MAX_UPLOAD" ] || [ "$RAW_MAX_UPLOAD" = "null" ]; then
  TAIGA_MAX_UPLOAD_FILE_SIZE="null"
else
  TAIGA_MAX_UPLOAD_FILE_SIZE="$(normalize_pos_int "$RAW_MAX_UPLOAD" "null")"
fi

TAIGA_ENABLE_GITHUB_AUTH="$(normalize_bool "${TAIGA_ENABLE_GITHUB_AUTH:-$TAIGA_ENABLE_OAUTH}")"
TAIGA_ENABLE_GITLAB_AUTH="$(normalize_bool "${TAIGA_ENABLE_GITLAB_AUTH:-$TAIGA_ENABLE_OAUTH}")"
TAIGA_ENABLE_OIDC_AUTH="$(normalize_bool "${TAIGA_ENABLE_OIDC_AUTH:-$TAIGA_ENABLE_OAUTH}")"

export \
  TAIGA_API_URL \
  TAIGA_EVENTS_URL \
  TAIGA_LEGACY_URL \
  TAIGA_EVENTS_MAX_MISSED_HEARTBEATS \
  TAIGA_EVENTS_HEARTBEAT_INTERVAL_TIME \
  TAIGA_EVENTS_RECONNECT_TRY_INTERVAL \
  TAIGA_DEFAULT_LANGUAGE \
  TAIGA_PUBLIC_REGISTER_ENABLED \
  TAIGA_ENABLE_LDAP \
  TAIGA_ENABLE_OAUTH \
  TAIGA_LOGIN_FORM_TYPE \
  TAIGA_MAX_UPLOAD_FILE_SIZE \
  TAIGA_ENABLE_GITHUB_AUTH \
  TAIGA_ENABLE_GITLAB_AUTH \
  TAIGA_ENABLE_OIDC_AUTH

# Render only explicitly allow-listed TAIGA_* variables to avoid clobbering JSON literals
envsubst '${TAIGA_API_URL} ${TAIGA_EVENTS_URL} ${TAIGA_LEGACY_URL} ${TAIGA_EVENTS_MAX_MISSED_HEARTBEATS} ${TAIGA_EVENTS_HEARTBEAT_INTERVAL_TIME} ${TAIGA_EVENTS_RECONNECT_TRY_INTERVAL} ${TAIGA_DEFAULT_LANGUAGE} ${TAIGA_PUBLIC_REGISTER_ENABLED} ${TAIGA_ENABLE_LDAP} ${TAIGA_ENABLE_OAUTH} ${TAIGA_LOGIN_FORM_TYPE} ${TAIGA_MAX_UPLOAD_FILE_SIZE} ${TAIGA_ENABLE_GITHUB_AUTH} ${TAIGA_ENABLE_GITLAB_AUTH} ${TAIGA_ENABLE_OIDC_AUTH}' \
  < "$TEMPLATE_PATH" > "$CONF_PATH"

echo "[taiga-conf] Rendered $CONF_PATH via envsubst."
