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
docker/     Compose de desenvolvimento, deploy e configuração do NGINX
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

### Listagem da equipe

Administradores podem consultar administradores e instrutores cadastrados:

```http
GET /api/v1/staff
Authorization: Bearer <access-token>
```

A resposta é uma lista ordenada por nome, com `id`, `name`, `email`, `role` e `status` de cada pessoa.

| Comando | O que faz |
| --- | --- |
| `npm run build` | Compila para `dist/` |
| `npm run lint` | oxlint com checagem de tipos |
| `npm test` | Testes unitários |
| `npm run test:e2e` | Testes end-to-end |

## Deploy de produção

O deploy usa `docker/docker-compose.prod.yml`: NGINX na porta 80, duas réplicas da API, Postgres e Redis em volumes nomeados. O NGINX distribui `/api` entre as réplicas e não usa afinidade de sessão; refresh tokens ficam no Postgres e o cache no Redis.

Pré-requisitos: Docker com Compose v2 e a porta 80 livre (ou outra, definida em `HTTP_PORT`).

1. Preencha o `.env`:

   ```bash
   cp .env.example .env
   ```

2. Baixe as imagens da API, publicadas pela CI no GitHub Packages:

   ```bash
   docker compose --env-file .env -f docker/docker-compose.prod.yml pull
   ```

3. Suba o ambiente. O serviço `migrate` aplica as migrations e cria o primeiro administrador com os `ADMIN_*` do `.env`, antes de a API iniciar:

   ```bash
   docker compose --env-file .env -f docker/docker-compose.prod.yml up -d
   ```

4. Verifique se os containers estão `healthy`. O `/api/health` só responde dentro da rede do Docker, e o Swagger fica desligado em produção:

   ```bash
   docker compose --env-file .env -f docker/docker-compose.prod.yml ps
   ```

Se já existir um administrador, nada é alterado: mudar `ADMIN_PASSWORD` depois não troca a senha. Se a API não subir, veja o motivo com `docker compose --env-file .env -f docker/docker-compose.prod.yml logs migrate`.

Para usar ou voltar a uma versão específica, defina `IMAGE_TAG` no `.env` (por exemplo, `sha-abc1234` ou `1.2.3`) e repita o `pull` e o `up`.

Acesse por `localhost`: o cookie do refresh token é `Secure` e, sem HTTPS, os navegadores só o aceitam nesse endereço (o Safari, nem nele). Quando o frontend estiver pronto, o mesmo NGINX serve os arquivos estáticos em `/`.

## CI

O workflow `.github/workflows/ci.yml` roda em PRs e na `main`, e cada etapa depende da anterior:

1. Validação do Compose, lint, testes unitários e build.
2. Testes e2e.
3. Build das imagens e smoke test com o Compose de produção.
4. Publicação no GitHub Packages, apenas na `main` e em tags `v*.*.*`.

A `main` publica `latest` e `sha-<commit>`; uma tag `v1.2.3` publica `1.2.3` e `sha-<commit>`.

## Decisões principais

- Access token de 15 min em memória; refresh token em cookie `httpOnly`, com apenas o hash no banco.
- Rotas em `/api/v1`; health check em `/api/health` e Swagger em `/api/docs`.
- Primeiro administrador criado pelo script `src/scripts/create-admin.ts`: automático no deploy e `npm run admin:create` em desenvolvimento.
- Erros e logs seguem um formato único, com request id.
- Deploy com Docker Compose: NGINX na borda (proxy reverso e load balancer), API em duas réplicas, Postgres e Redis. Quando o frontend estiver pronto, o mesmo NGINX serve o conteúdo estático.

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
