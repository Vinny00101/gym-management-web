# syntax=docker/dockerfile:1

ARG NODE_VERSION=22.23.5

# O build roda type-check (vue-tsc) e vite build; só o dist/ segue adiante.
FROM node:${NODE_VERSION}-alpine AS builder
WORKDIR /app
ENV NPM_CONFIG_AUDIT=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_UPDATE_NOTIFIER=false
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY . .
RUN npm run build

# Imagem só com os arquivos estáticos: a cada deploy, copia o build para o volume
# servido pelo NGINX e encerra, como o migrate faz com as migrations.
FROM alpine:3.22 AS production
COPY --from=builder /app/dist /dist
CMD ["sh", "-c", "find /srv/html -mindepth 1 -delete && cp -R /dist/. /srv/html/"]
