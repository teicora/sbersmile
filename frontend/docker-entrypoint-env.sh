#!/bin/sh
set -eu

KEY_ESCAPED=$(printf '%s' "${VITE_YANDEX_MAPS_API_KEY:-}" | sed 's/\\/\\\\/g; s/"/\\"/g' | tr -d '\r\n')
printf 'window.__ENV__ = { VITE_YANDEX_MAPS_API_KEY: "%s" };\n' "$KEY_ESCAPED" > /usr/share/nginx/html/env-config.js
