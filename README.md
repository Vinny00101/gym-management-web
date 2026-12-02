# Gestão de Academia

Sistema web para gestão de uma academia de ginástica, desenvolvido como Trabalho Final da disciplina Programação para a Web II (UFPI). É composto por uma API RESTful (NestJS) e um frontend (Vue), no mesmo repositório.

## Sobre o projeto

A API cobre o dia a dia de uma academia em um fluxo único, em vez de cadastros soltos: o administrador cadastra o membro e associa um instrutor, o instrutor monta o plano de treino, o membro faz check-in ao chegar e o administrador acompanha a frequência e os horários de maior movimento.

O sistema tem três papéis, cada um com acesso apenas ao que lhe cabe:

- **admin**: cadastra membros e equipe, altera a situação dos membros e consulta os indicadores da academia;
- **trainer** (instrutor): cria e atribui planos de treino e acompanha a frequência dos membros associados a ele;
- **member** (membro): consulta o próprio treino, faz check-in e vê o próprio histórico.

Além das regras de negócio, o projeto foca em requisitos de qualidade: pipeline de middlewares, formato padronizado de erros, segurança baseada no OWASP ASVS (hash de senha, JWT de curta duração, controle de acesso por papel e por posse do recurso), cache com Redis, múltiplas instâncias da API atrás do NGINX e deploy com Docker Compose e GitHub Actions.

## Stack

| Camada | Tecnologia |
| --- | --- |
| Backend | Node.js 22+, TypeScript, NestJS 12 (ESM) |
| Banco | PostgreSQL com Prisma |
| Cache | Redis (`@nestjs/cache-manager`) |
| Autenticação | JWT (15 min) e hash de senha com argon2 |
| Validação | `class-validator` + `ValidationPipe` |
| Segurança | `helmet` e `@nestjs/throttler` |
| Logs | `nestjs-pino` com request id |
| Testes | Vitest + supertest |
| Deploy | Docker Compose com NGINX (proxy reverso e balanceador) |
| Frontend | Vue 3, Vite, TypeScript, Pinia, Vue Router e Axios |

O backend usa ESM: imports relativos terminam em `.js`. O código vive em `modules/` (domínios), `infra/` (infraestrutura) e `shared/` (regras comuns); as rotas ficam em `/api/v1`.

## Estrutura

```text
backend/    API NestJS + Prisma
frontend/   Vue 3 + Vite
docs/       requisitos, arquitetura e padrões
docker/     Compose de desenvolvimento e deploy, configuração do NGINX (nginx/) e scripts (scripts/)
```

## Como rodar

1. Crie o `.env` a partir do exemplo e preencha `DATABASE_URL`, `POSTGRES_*`, `REDIS_URL`, `JWT_SECRET` e `ADMIN_*`:

   ```bash
   cp .env.example .env
   ```

2. Suba PostgreSQL e Redis:

   ```bash
   docker compose --env-file .env -f docker/docker-compose.dev.yml up -d
   ```

3. Instale, migre, crie o primeiro administrador e inicie a API:

   ```bash
   cd backend
   npm install
   npm run prisma:migrate
   npm run admin:create
   npm run start:dev
   ```

API em `http://localhost:3000`, Swagger em `/api/docs` e health check em `/api/health`.

**Frontend:** em outro terminal, inicie o frontend:

```bash
cd frontend
npm install
npm run dev
```

Abre em `http://localhost:5173`. O Vite encaminha `/api` para a API local; para usar outro endereço, defina `API_PROXY_TARGET`.

**Comandos do backend**, executados em `backend/`:

| Comando | O que faz |
| --- | --- |
| `npm run build` | Compila para `dist/` |
| `npm run lint` | oxlint com checagem de tipos |
| `npm test` | Testes unitários |
| `npm run test:e2e` | Testes end-to-end |

## Deploy de produção

O deploy usa `docker/docker-compose.prod.yml`: NGINX na porta 80, painel web, duas réplicas da API, Postgres e Redis em volumes nomeados. O NGINX serve o painel em `/` e distribui `/api` entre as réplicas, na mesma origem; não há afinidade de sessão: refresh tokens ficam no Postgres e o cache no Redis.

Pré-requisitos: Docker com Compose v2 e a porta 80 livre (ou outra, definida em `HTTP_PORT`).

1. Preencha o `.env`:

   ```bash
   cp .env.example .env
   ```

2. Baixe as imagens da API, do `migrate` e do painel, publicadas pela CI no GitHub Packages:

   ```bash
   docker compose --env-file .env -f docker/docker-compose.prod.yml pull
   ```

3. Suba o ambiente. O serviço `migrate` aplica as migrations e cria o primeiro administrador com os `ADMIN_*` do `.env`, antes de a API iniciar; o serviço `frontend` copia o build do painel para o volume servido pelo NGINX e encerra:

   ```bash
   docker compose --env-file .env -f docker/docker-compose.prod.yml up -d
   ```

4. Verifique se os containers estão `healthy`. O `/api/health` só responde dentro da rede do Docker, e o Swagger fica desligado em produção:

   ```bash
   docker compose --env-file .env -f docker/docker-compose.prod.yml ps
   ```

Se já existir um administrador, nada é alterado: mudar `ADMIN_PASSWORD` depois não troca a senha. Se a API não subir, veja o motivo com `docker compose --env-file .env -f docker/docker-compose.prod.yml logs migrate`.

Para usar ou voltar a uma versão específica, defina `IMAGE_TAG` no `.env` (por exemplo, `sha-abc1234` ou `1.2.3`) e repita o `pull` e o `up`.

Acesse por `localhost`: o cookie do refresh token é `Secure` e, sem HTTPS, os navegadores só o aceitam nesse endereço (o Safari, nem nele). Fora do `localhost`, use HTTPS.

### Servidor com domínio e HTTPS

Num servidor com domínio próprio, `docker/docker-compose.https.yml` entra por cima do Compose de produção: o NGINX passa a atender em HTTPS com certificado do Let's Encrypt (`docker/nginx/nginx-https.conf`), a porta 80 só redireciona para HTTPS e o serviço `certbot` renova o certificado sozinho. Painel e API continuam no mesmo domínio.

Pré-requisitos: o registro A do domínio apontando para o IP do servidor e as portas 80 e 443 liberadas. Com `DOMAIN` e `LETSENCRYPT_EMAIL` no `.env`, o `docker/scripts/deploy.sh` emite o primeiro certificado sozinho. Para emitir à mão (`--staging` gera um certificado de teste, sem gastar o limite de emissões do Let's Encrypt):

```bash
sh docker/scripts/init-cert.sh --staging
sh docker/scripts/init-cert.sh
```

### Deploy contínuo

Depois da publicação das imagens, o job de deploy da CI copia por SSH só a pasta `docker/` (Compose, NGINX e scripts) para `~/gym-management` no servidor e roda `docker/scripts/deploy.sh` com a tag `sha-<commit>`. O script baixa as imagens, sobe o ambiente (com HTTPS se houver `DOMAIN` no `.env`) e espera o NGINX ficar saudável. O `.env` e os volumes ficam só no servidor; nenhum código é clonado lá.

Configuração única do servidor (Ubuntu):

1. Instale o Docker e libere o usuário:

   ```bash
   sudo apt update && sudo apt install -y docker.io docker-compose-v2
   sudo usermod -aG docker "$USER"
   ```

2. Crie `~/gym-management/.env` com as variáveis de produção: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `JWT_SECRET` (gere com `openssl rand -hex 32`), `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DOMAIN` e `LETSENCRYPT_EMAIL`. As demais têm padrão no Compose.

3. Gere um par de chaves só para o deploy (fora do servidor) e autorize a pública no servidor, em `~/.ssh/authorized_keys`:

   ```bash
   ssh-keygen -t ed25519 -N "" -C github-actions-deploy -f gym-deploy
   ```

4. Em **Settings > Environments**, crie o environment `production` com os segredos:

   | Segredo | Valor |
   |---|---|
   | `DEPLOY_HOST` | IP ou domínio do servidor |
   | `DEPLOY_USER` | usuário do SSH (`ubuntu` na AWS) |
   | `DEPLOY_SSH_KEY` | conteúdo da chave privada `gym-deploy` |
   | `DEPLOY_KNOWN_HOSTS` | saída de `ssh-keyscan -t ed25519 <IP do servidor>` |

5. Libere a porta 22 para os runners do GitHub, cujos IPs mudam a cada execução. O acesso continua só por chave.

## CI

O workflow `.github/workflows/ci.yml` roda em PRs e na `main`, e cada etapa depende da anterior:

1. Validação do Compose, lint, testes unitários e build.
2. Testes e2e.
3. Build das imagens (API, `migrate` e painel) e smoke test com o Compose de produção.
4. Publicação no GitHub Packages, apenas na `main` e em tags `v*.*.*`.
5. Deploy no servidor por SSH, apenas na `main`.

A `main` publica `latest` e `sha-<commit>`; uma tag `v1.2.3` publica `1.2.3` e `sha-<commit>`.

## Decisões principais

- Access token de 15 min em memória; refresh token em cookie `httpOnly`, com apenas o hash no banco.
- Rotas em `/api/v1`; health check em `/api/health` e Swagger em `/api/docs`.
- Primeiro administrador criado pelo script `src/scripts/create-admin.ts`: automático no deploy e `npm run admin:create` em desenvolvimento.
- Erros e logs seguem um formato único, com request id.
- Deploy com Docker Compose: NGINX na borda (proxy reverso, load balancer e arquivos do painel), API em duas réplicas, Postgres e Redis; HTTPS com Let's Encrypt num Compose adicional.

A arquitetura e a pipeline de requisições estão em [docs/architecture.md](docs/architecture.md) e [docs/requirements.md](docs/requirements.md).

## Convenção de commits

Formato: `<tipo>(<escopo>): <descrição>`, com descrição no imperativo, em português e sem ponto final.

Tipos: `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `build`, `ci`, `style`, `chore`.

Exemplo: `feat(auth): adiciona login com e-mail e senha`

`feat` e `fix` geram as entradas do [CHANGELOG](CHANGELOG.md). Mudanças incompatíveis usam `!` ou `BREAKING CHANGE:`.

## Documentação

- [Requisitos](docs/requirements.md)
- [Arquitetura](docs/architecture.md)
- [Posse do recurso](docs/ownership-pattern.md)
- [Changelog](CHANGELOG.md)

## Escopo por etapa

| Etapa | Foco | Requisitos |
| --- | --- | --- |
| Parte 1 | Base da API, autenticação e membros | RF01–RF07, RNF01–RNF10, RNF14, RD01, RD05, RD09–RD11 |
| Parte 2 | Treinos e check-in | RF08–RF14, RD02, RD03, RD06–RD08 |
| Parte 3 | Relatórios, cache e deploy | RF15–RF18, RNF11–RNF13, RNF15, RNF16, RD04, RD12 |
