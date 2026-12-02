#!/bin/sh
# Atualiza o ambiente no servidor. Chamado pela CI (job de deploy) depois de copiar
# a pasta docker/; o .env fica só no servidor, ao lado dela.
#
# Uso, na pasta do deploy:
#   IMAGE_TAG=sha-abc1234 sh docker/scripts/deploy.sh
# Sem IMAGE_TAG, vale o do .env.
#
# Com DOMAIN no .env, sobe também o docker-compose.https.yml e, se ainda não houver
# certificado, emite o primeiro antes de iniciar o NGINX.
set -eu

cd "$(dirname "$0")/../.."

if [ ! -f .env ]; then
    echo "Crie o .env em $(pwd) antes do primeiro deploy." >&2
    exit 1
fi

env_value() {
    grep "^$1=" .env | tail -n 1 | cut -d= -f2- | tr -d '\r'
}

FILES="-f docker/docker-compose.prod.yml"
if [ -n "$(env_value DOMAIN)" ]; then
    FILES="$FILES -f docker/docker-compose.https.yml"
fi
COMPOSE="docker compose --env-file .env $FILES"

$COMPOSE pull --quiet

if [ -n "$(env_value DOMAIN)" ]; then
    has_cert=false
    if docker volume inspect gym-letsencrypt >/dev/null 2>&1 \
        && docker run --rm -v gym-letsencrypt:/le:ro --entrypoint test certbot/certbot:v5.10.0 \
            -f /le/live/gym-management/fullchain.pem; then
        has_cert=true
    fi
    if [ "$has_cert" = false ]; then
        sh docker/scripts/init-cert.sh
    fi
fi

# A variável IMAGE_TAG do ambiente tem prioridade sobre a do .env.
$COMPOSE up -d --remove-orphans

# Espera o NGINX ficar saudável: ele só inicia depois da API, do migrate e do frontend.
for _ in $(seq 60); do
    status=$(docker inspect -f '{{.State.Health.Status}}' gym-nginx 2>/dev/null || echo starting)
    if [ "$status" = healthy ]; then
        docker image prune -f >/dev/null
        $COMPOSE ps
        echo "Deploy concluído (${IMAGE_TAG:-$(env_value IMAGE_TAG)})."
        exit 0
    fi
    sleep 5
done

echo "O NGINX não ficou saudável em 5 minutos." >&2
$COMPOSE ps -a >&2
$COMPOSE logs --tail 50 >&2
exit 1
