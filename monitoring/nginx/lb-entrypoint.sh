#!/bin/sh
set -eu

DOMAIN="${DOMAIN:-sbersmile.dggz.tech}"
LIVE_DIR="/etc/letsencrypt/live/${DOMAIN}"
FALLBACK_DIR="/etc/nginx/fallback-tls"
ACTIVE_DIR="/etc/nginx/active-tls"
CURRENT_MODE="fallback"

mkdir -p "${ACTIVE_DIR}"

sync_certs() {
    if [ -f "${LIVE_DIR}/fullchain.pem" ] && [ -f "${LIVE_DIR}/privkey.pem" ]; then
        SRC_CERT="${LIVE_DIR}/fullchain.pem"
        SRC_KEY="${LIVE_DIR}/privkey.pem"
        CURRENT_MODE="letsencrypt"
    else
        SRC_CERT="${FALLBACK_DIR}/server.crt"
        SRC_KEY="${FALLBACK_DIR}/server.key"
        CURRENT_MODE="fallback"
    fi

    if [ ! -f "${ACTIVE_DIR}/fullchain.pem" ] || ! cmp -s "${SRC_CERT}" "${ACTIVE_DIR}/fullchain.pem" || ! cmp -s "${SRC_KEY}" "${ACTIVE_DIR}/privkey.pem"; then
        cp "${SRC_CERT}" "${ACTIVE_DIR}/fullchain.pem"
        cp "${SRC_KEY}" "${ACTIVE_DIR}/privkey.pem"
        echo "LB TLS: активирован сертификат (${CURRENT_MODE}) для ${DOMAIN}"
        return 0
    fi
    return 1
}

sync_certs || true

(
    while true; do
        if [ "${CURRENT_MODE}" = "letsencrypt" ]; then
            sleep 300
        else
            sleep 5
        fi
        if sync_certs; then
            if nginx -t >/dev/null 2>&1; then
                nginx -s reload || true
                echo "LB TLS: nginx перезагружен с сертификатом (${CURRENT_MODE})"
            fi
        fi
    done
) &

exec nginx -g "daemon off;"
