# Arquitetura do projeto

Voltar para o [README](../README.md).
Este documento apresenta a arquitetura atual do projeto.

## Estrutura do repositório

```text
.
├── .github/workflows/ci.yml       # testes, build, smoke test e publicação no GHCR
├── backend/                       # API NestJS
│   ├── prisma/                    # schema.prisma e migrations
│   ├── src/                       # código da API
│   ├── test/                      # testes e2e e setup compartilhado
│   ├── Dockerfile                 # imagens da API e do migrate
│   └── prisma.config.ts
├── frontend/                      # painel Vue 3 + Vite
│   ├── public/                    # arquivos estáticos
│   └── src/                       # código do painel
├── docker/
│   ├── docker-compose.dev.yml     # Postgres e Redis para desenvolvimento
│   ├── docker-compose.prod.yml    # NGINX, painel, API, migrate, Postgres e Redis
│   ├── docker-compose.https.yml   # HTTPS com Let's Encrypt e renovação (certbot)
│   ├── nginx/                     # configuração do NGINX, em HTTP e em HTTPS
│   └── scripts/                   # deploy, emissão do certificado e recarga do NGINX
├── docs/                          # requisitos, arquitetura e padrões
└── .env.example                   # variáveis do backend e do Compose
```

## Backend

```text
backend/src/
├── main.ts                    # bootstrap + setupApp(app)
├── app/
│   ├── app.module.ts          # composição: infra + shared + módulos de domínio
│   ├── app.config.ts          # pipeline HTTP (helmet, Swagger, versão), comum aos testes
│   └── app.observability.ts   # nestjs-pino, Observe e Terminus
├── infra/
│   ├── config/                # ConfigModule + validação do ambiente com Joi
│   ├── database/              # PrismaModule + PrismaService
│   ├── cache/                 # CacheModule (Redis), cache-keys.ts e cache-ops.ts
│   └── health/                # HealthController → /api/health
├── shared/
│   ├── identity/              # JWT, guards globais, throttler, decorators, OwnershipService
│   ├── errors/                # ApiExceptionFilter (RNF02)
│   ├── security/              # SecurityEventService/interceptor + SensitiveDataInterceptor
│   └── middleware/            # request id, sanitização, validação e pipes
├── modules/
│   ├── auth/                  # RF01 — login, refresh, logout, PasswordService, RefreshTokenService
│   ├── members/               # RF03–RF07
│   ├── staff/                 # RF02
│   ├── workout-plans/         # RF08–RF12, RF18 e RF19
│   ├── check-ins/             # RF13–RF14
│   └── reports/               # RF15–RF17
├── scripts/                   # tarefas fora da API: criação do primeiro administrador
└── generated/prisma/          # código gerado pelo Prisma — não editar
```

Cada módulo segue o mesmo formato:

```text
modules/workout-plans/
├── workout-plans.module.ts
├── workout-plans.controller.ts    # um módulo pode ter mais de um controller
├── workout-plans.service.ts
├── dto/
├── workout-plans.service.spec.ts
└── README.md
```

O `README.md` de cada módulo descreve: **Responsabilidade** (RF/RD atendidos), **Rotas**, **Regras de negócio**, **Dependências** e **Fora do escopo**. Assim a fronteira de cada módulo fica explícita e revisável.

### Fronteiras

| Pasta | Responsabilidade | Não faz |
| --- | --- | --- |
| `app/` | Composição dos módulos, pipeline HTTP global e observabilidade (pino, Observe) | Regras de negócio |
| `infra/` | Adaptadores para sistemas externos (Postgres, Redis, env) e health check | Regras de negócio, autorização por papel/posse |
| `shared/` | Regras que atravessam domínios (authN/authZ, formato de erro, segurança, sanitização) | Regras de um domínio específico |
| `modules/` | Casos de uso de um domínio | Configuração de banco/cache, pipeline global |
| `scripts/` | Tarefas executadas fora da API, uma vez por deploy ou sob demanda | Atender requisições HTTP |

## Frontend

```text
frontend/src/
├── main.ts          # inicialização do Vue
├── App.vue          # componente raiz
├── router.ts        # rotas
├── views/           # telas (home/ reúne os blocos da tela inicial)
├── components/      # componentes reutilizáveis
├── stores/          # estado: auth, directory e toast
├── lib/             # cliente HTTP, tipos e utilitários
└── style.css        # estilos globais
```

## Deploy

O deploy usa Docker Compose, sem orquestração Kubernetes. A borda fica com o NGINX, responsável por roteamento e balanceamento de carga entre as réplicas da API. A API roda em duas instâncias stateless, com Postgres e Redis em volumes nomeados.

O compose de deploy fica em `docker/docker-compose.prod.yml`, ao lado do compose de desenvolvimento, e a configuração do NGINX em `docker/nginx/`. O serviço `migrate` aplica as migrations do Prisma e cria o primeiro administrador antes de liberar as réplicas; as variáveis `ADMIN_*` só chegam a ele. O NGINX atende em HTTP, distribui as requisições em round-robin, reconsulta o DNS do Docker para acompanhar as réplicas e tenta a próxima quando uma não responde. As imagens da API, do `migrate` e do painel vêm do GitHub Packages (GHCR), publicadas pela CI depois dos testes e do smoke test. Não há afinidade de sessão: refresh tokens ficam no Postgres e o cache no Redis.

O mesmo NGINX serve o painel em `/` e encaminha `/api` para a API, na mesma origem e sem CORS. A imagem do painel só contém o build do Vue: a cada deploy, o serviço `frontend` o copia para um volume montado no NGINX e encerra, como o `migrate`.

Num servidor com domínio, `docker/docker-compose.https.yml` troca a configuração do NGINX pela versão com HTTPS (Let's Encrypt), em que a porta 80 só redireciona e atende o desafio de validação. O primeiro certificado é emitido por `docker/scripts/init-cert.sh`; o serviço `certbot` renova e o NGINX recarrega a configuração a cada 12 horas.

Na `main`, depois da publicação das imagens, a CI envia por SSH só a pasta `docker/` ao servidor e executa `docker/scripts/deploy.sh` com a tag do commit. O `.env` e os volumes ficam apenas no servidor.
