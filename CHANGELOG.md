# Changelog

## [1.1.0] - 2026-12-02

### Deploy

- Painel web publicado como imagem `gym-management-web` e servido pelo NGINX em `/`, na mesma origem da API
- HTTPS com Let's Encrypt em `docker/docker-compose.https.yml`: a porta 80 só redireciona, com HSTS e renovação automática pelo `certbot`
- Configuração do NGINX em `docker/nginx/` e scripts em `docker/scripts/`
- Deploy contínuo: a `main` envia por SSH só a pasta `docker/` ao servidor e sobe as imagens do commit com `docker/scripts/deploy.sh`

### CI

- Build e publicação da imagem do painel; o smoke test confere `/` e uma rota da SPA

## [1.0.0] - 2026-12-01

Primeira versão estável: relatórios, cache, histórico e compartilhamento de planos, painel web, deploy e CI (RF15–RF19, RNF11, RNF13–RNF15, RD04 e RD12).

### Mudanças incompatíveis

- `POST /api/v1/workout-plans` não aceita mais `memberId`: o plano é criado sem membros e atribuído em `POST /api/v1/workout-plans/:planId/assign`
- `npm run prisma:seed` e `prisma/seed.mjs` removidos; o administrador é criado por `npm run admin:create` ou automaticamente no deploy

### Relatórios

- Frequência diária e mensal (RF15, #61)
- Membros ativos sem check-in recente, com posse por instrutor (RF16/RD04, #62)
- Horários de pico em faixas de uma hora (RF17/RD12, #63)

### Planos de treino e equipe

- Histórico de alterações do plano, gravado na mesma transação da mudança (RF18, #64)
- Listagem e consulta de planos, com busca e paginação (RF19)
- Plano compartilhado: um mesmo plano pode ser o treino atual de vários membros
- Listagem da equipe em `GET /api/v1/staff`

### Cache

- Treino atual do membro no Redis, com verificação de posse e invalidação nas alterações (RNF11, #65)
- Indicadores dos relatórios no Redis, com TTL configurável (RNF11, #66)

### Frontend

- Painel em Vue 3 com telas e navegação por papel (admin, instrutor e membro)
- Login, membros, equipe, planos de treino, check-ins, relatórios, treino atual e perfil

### Deploy

- Compose de produção com NGINX, duas réplicas da API, Postgres e Redis persistentes (RNF13/RNF14/RNF15, #67)
- Dockerfile multi-stage, com imagens separadas para API e `migrate`, sem root
- NGINX com balanceamento round-robin e nova tentativa em outra réplica quando a conexão falha
- Migrations e primeiro administrador executados pelo serviço `migrate`, antes da API

### CI

- Pipeline no GitHub Actions: lint, testes unitários, build, e2e e smoke test com o Compose de produção (RNF15, #68)
- Imagens da API e do `migrate` publicadas no GitHub Packages, na `main` e em tags `v*.*.*`

### Segurança

- Swagger desligado em produção e `/api/health` bloqueado para acesso externo
- `X-Request-Id` e `X-Forwarded-For` definidos pelo NGINX, descartando os valores enviados pelo cliente
- Variáveis `ADMIN_*` entregues apenas ao `migrate`; a API não depende mais delas para iniciar
- E-mail do administrador normalizado e senha de 8 a 128 caracteres na criação

### Correções e documentação

- Health check passa a usar o `TerminusModule`
- Mensagens de erro e de validação da API padronizadas em português
- Testes não dependem mais de um `.env` local
- README e arquitetura atualizados com a estrutura e o deploy atuais

## [0.2.0] - 2026-11-27

Treinos e check-ins da Parte 2, construídos sobre a arquitetura reorganizada do backend (RF08–RF14, RD02, RD03, RD06–RD08 e RD11).

### Arquitetura e configuração

- Documentação da arquitetura projeto.
- Módulos de infraestrutura em `infra/` e cache Redis com fallback em memória nos testes
- Observabilidade centralizada em `app.observability.ts` 
- Pipeline HTTP centralizada em `app.config.ts` (`setupApp()` e `configureHttp()`), com helmet, Swagger gerado por factory, validação, interceptadores e filtro de erro compartilhados entre `main.ts` e os testes e2e
- Rotas versionadas sob `/api/v1`, Swagger em `/api/docs` e health check estável entre versões
- Módulos por domínio em `modules/`: `auth`, `members`, `staff`, `workout-plans` e `check-ins`
- Mensagens de erro e metadados do Swagger padronizados em português
- Documentação enxuta: removidos o template de PR padrão e o checklist da Parte 2, cujo histórico passa a ser registrado neste changelog

### Parte 2: treinos e check-in

- Modelagem e migração de `WorkoutPlan`, `WorkoutDivision`, `Exercise` e `CheckIn` (P2-01, #34)
- Criação de plano de treino com divisões (RF08, P2-02, #35)
- Inclusão de exercícios nas divisões (RF09, P2-03, #36)
- Atribuição de plano ao membro sem remover planos anteriores (RF10/RD07, P2-04, #37)
- Edição transacional de plano, divisões e exercícios (RF11/RD08, P2-05, #38)
- Consulta do treino atual com controle de posse (RF12/RD06/RD11, P2-06, #39)
- Check-in de membro ativo com data local e unicidade diária (RF13/RD02/RD03, P2-07, #40)
- Consulta paginada do histórico com filtros de período e posse (RF14/RD11, P2-08, #41)
- Testes unitários, e2e, documentação Swagger e fluxo ponta a ponta da Parte 2 (#42)

## [0.1.0] - 2026-11-20

Base da API, autenticação e gestão de membros (RF01–RF07, RNF01–RNF10, RNF14, RD01, RD05, RD09–RD11).

### Implementado

- Estrutura do repositório (`backend/`, `frontend/`, `docs/`), projeto NestJS 12, `.env.example`, validação de variáveis e Docker Compose de desenvolvimento
- Prisma com PostgreSQL, migrações iniciais de usuários e seed do primeiro administrador
- `helmet`, `GET /api/health`, Swagger em `/api/docs` e tratamento de erros centralizado
- Pipeline de middlewares: request id, logging, sanitização, validação, JWT de 15 min e autorização por papel e posse
- Login, refresh com rotação e logout: access token no cliente, refresh token em cookie `httpOnly` e hash SHA-256 no banco
- `PasswordService` com argon2, limite de 5 logins/min por IP e eventos de segurança
- Cadastro de instrutores/administradores e de membros, listagem com filtros, edição de dados e situação
- Associação de instrutor responsável e consulta do próprio perfil e do instrutor
- Testes unitários e e2e de autenticação, posse, refresh token e gestão de membros
