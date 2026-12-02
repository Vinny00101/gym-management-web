#!/bin/sh
# Emite o primeiro certificado do Let's Encrypt para o DOMAIN do .env.
# Roda uma única vez, com o NGINX parado: o certbot ocupa a porta 80 sozinho.
# As renovações seguintes ficam com o serviço certbot do docker-compose.https.yml.
#
# Uso, na raiz do projeto:
#   sh docker/scripts/init-cert.sh            certificado válido
#   sh docker/scripts/init-cert.sh --staging  certificado de teste (sem limite de emissões)
set -eu

cd "$(dirname "$0")/../.."

env_value() {
    grep "^$1=" .env | tail -n 1 | cut -d= -f2- | tr -d '\r'
}

DOMAIN=$(env_value DOMAIN)
LETSENCRYPT_EMAIL=$(env_value LETSENCRYPT_EMAIL)

if [ -z "$DOMAIN" ] || [ -z "$LETSENCRYPT_EMAIL" ]; then
    echo "Defina DOMAIN e LETSENCRYPT_EMAIL no .env." >&2
    exit 1
fi

STAGING=""
if [ "${1:-}" = "--staging" ]; then
    STAGING="--staging"
fi

COMPOSE="docker compose --env-file .env -f docker/docker-compose.prod.yml -f docker/docker-compose.https.yml"

$COMPOSE stop nginx 2>/dev/null || true

# --force-renewal permite repetir depois de um --staging. --cert-name fixa o caminho
# lido pelo nginx-https.conf.
$COMPOSE run --rm --no-deps -p 80:80 --entrypoint certbot certbot \
    certonly --standalone $STAGING \
    --cert-name gym-management \
    -d "$DOMAIN" \
    --email "$LETSENCRYPT_EMAIL" \
    --agree-tos --no-eff-email --non-interactive --force-renewal

echo "Certificado emitido para $DOMAIN. Suba o ambiente com:"
echo "  $COMPOSE up -d"
