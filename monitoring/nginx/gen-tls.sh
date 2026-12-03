#!/bin/sh
set -eu

dir="$(cd "$(dirname "$0")" && pwd)/tls"
mkdir -p "$dir"

if [ -f "$dir/server.crt" ] && [ -f "$dir/server.key" ]; then
    echo "Сертификат уже есть: $dir/server.crt"
    exit 0
fi

openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
    -keyout "$dir/server.key" \
    -out "$dir/server.crt" \
    -subj "/CN=localhost" \
    -addext "subjectAltName=DNS:localhost,DNS:lb,IP:127.0.0.1"

chmod 600 "$dir/server.key"
echo "Самоподписанный сертификат создан в $dir"
