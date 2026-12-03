#!/bin/sh
set -eu

DOMAIN="${DOMAIN:-sbersmile.dggz.tech}"
EMAIL="${ACME_EMAIL:-admin@dggz.tech}"
WEBROOT="/var/www/certbot"
LIVE_CERT="/etc/letsencrypt/live/${DOMAIN}/fullchain.pem"

trap 'exit 0' TERM INT

probe_domain() {
    TOKEN="probe-$(date +%s)-$$"
    mkdir -p "${WEBROOT}/.well-known/acme-challenge"
    printf '%s' "${TOKEN}" > "${WEBROOT}/.well-known/acme-challenge/sbersmile-probe"
    RESULT="$(wget -qO- -T 5 "http://${DOMAIN}/.well-known/acme-challenge/sbersmile-probe" 2>/dev/null || true)"
    rm -f "${WEBROOT}/.well-known/acme-challenge/sbersmile-probe"
    [ "${RESULT}" = "${TOKEN}" ]
}

sleep 5

while true; do
    if [ -f "${LIVE_CERT}" ]; then
        echo "Certbot: проверяю продление сертификата для ${DOMAIN}"
        certbot renew --webroot -w "${WEBROOT}" --non-interactive --quiet || true
        SLEEP_SEC=43200
    elif probe_domain; then
        echo "Certbot: домен ${DOMAIN} доступен на этом хосте, выпускаю сертификат Let's Encrypt"
        if certbot certonly --webroot -w "${WEBROOT}" \
            -d "${DOMAIN}" \
            --email "${EMAIL}" \
            --agree-tos \
            --no-eff-email \
            --non-interactive; then
            SLEEP_SEC=43200
        else
            echo "Certbot: выпуск не удался, повторная попытка через 30 минут"
            SLEEP_SEC=1800
        fi
    else
        echo "Certbot: домен ${DOMAIN} пока не отвечает по HTTP :80 на этом хосте — локальный fallback TLS, повторная проверка через 60 с"
        SLEEP_SEC=60
    fi
    sleep "${SLEEP_SEC}" &
    wait $! || true
done
