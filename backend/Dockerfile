# syntax=docker/dockerfile:1

ARG NODE_VERSION=22.23.5

FROM node:${NODE_VERSION}-alpine AS base
WORKDIR /app
ENV NPM_CONFIG_AUDIT=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_UPDATE_NOTIFIER=false

# Só os manifests entram nas camadas de dependências: alterar src/ não reinstala nada.
FROM base AS manifests
COPY package.json package-lock.json ./

# --ignore-scripts evita o postinstall (prisma generate), que exigiria o schema.
FROM manifests AS deps
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts

# O prebuild executa o prisma generate antes do nest build.
FROM deps AS builder
COPY nest-cli.json tsconfig.json tsconfig.build.json prisma.config.ts ./
COPY prisma ./prisma
COPY src ./src
RUN npm run build

# --omit=optional remove a CLI do Prisma e o TypeScript, peers opcionais do
# @prisma/client que --omit=dev sozinho mantém. O argon2 usa o binário pré-compilado.
FROM manifests AS prod-deps
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --omit=optional --ignore-scripts

# Sem --omit=optional, para manter a CLI do Prisma. O rebuild baixa o schema
# engine no build: em produção a rede do serviço é interna, sem acesso externo.
FROM manifests AS migrate-deps
RUN apk add --no-cache openssl
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --ignore-scripts \
    && npm rebuild @prisma/engines --foreground-scripts

# Executa as migrations e cria o primeiro administrador; não faz parte da imagem da API.
FROM base AS migrate
RUN apk add --no-cache openssl
ENV NODE_ENV=production
COPY --from=migrate-deps /app/node_modules ./node_modules
# dotenv é devDependency, mas o prisma.config.ts depende dele.
COPY --from=deps /app/node_modules/dotenv ./node_modules/dotenv
COPY package.json prisma.config.ts ./
COPY prisma ./prisma
COPY --from=builder /app/dist ./dist
USER node
CMD ["sh", "-c", "npm run prisma:migrate:deploy && node dist/scripts/create-admin.js"]

# Os arquivos pertencem ao root e o processo roda como node: a aplicação não
# consegue alterar o próprio código.
FROM base AS production
ENV NODE_ENV=production
COPY --from=prod-deps /app/node_modules ./node_modules
COPY package.json ./
COPY --from=builder /app/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT ?? 3000}/api/health`).then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "dist/main.js"]
