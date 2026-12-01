# Módulo `reports`

## Responsabilidade

RF15, RF16 e RF17: indicadores de frequência da academia, lista de membros ativos sem frequência recente e horários de pico. Nenhum registro individual de check-in sai do banco nos indicadores.

## Rotas

- `GET /api/v1/reports/frequency` — totais de check-ins por dia e por mês.
- `GET /api/v1/reports/peak-hours` — check-ins por faixa de uma hora em um dia.
- `GET /api/v1/reports/inactive-members` — membros ativos sem check-in nos últimos 30 dias.

## Regras de negócio

### Frequência (RF15)

- Apenas `admin` acessa; `trainer` e `member` recebem `403`.
- `from` e `to` são opcionais, no formato `YYYY-MM-DD` em `America/Sao_Paulo`, e inclusivos.
- Sem período, considera os últimos 30 dias locais, incluindo hoje.
- `from` maior que `to` ou data fora do calendário retorna `400`.
- A agregação diária usa `prisma.checkIn.groupBy` por `localDate`; o total mensal reduz os totais diários em memória, sem trazer check-ins individuais.
- Cada item de `daily` tem `period` (`YYYY-MM-DD`) e `total`; cada item de `monthly` tem `period` (`YYYY-MM`) e `total`.

### Horários de pico (RF17/RD12)

- Apenas `admin` acessa; `trainer` e `member` recebem `403`.
- `date` é opcional, no formato `YYYY-MM-DD` em `America/Sao_Paulo`; sem `date`, usa o dia atual local.
- Data inválida ou fora do calendário retorna `400`.
- A hora local é gravada em `CheckIn.localHour` (`Int`, 0–23) no momento do check-in, calculada a partir de `checkedInAt` em `America/Sao_Paulo`.
- A agregação usa `prisma.checkIn.groupBy` por `localHour` filtrado por `localDate`; nenhum check-in individual é carregado.
- A resposta traz `date` e sempre 24 itens `{ hour, total }`, de 0 a 23, com total zero nas horas vazias.

### Membros sem frequência (RF16/RD04)

- `admin` vê todos os membros; `trainer` vê apenas os membros com `instructorId` igual ao seu. `member` recebe `403`.
- Sem frequência é o membro ativo sem check-in a partir de hoje menos 30 dias em `America/Sao_Paulo`; o último check-in precisa ser anterior a essa data.
- O filtro de posse e o corte de 30 dias ficam no `where` do Prisma. Membros sem nenhum check-in também entram, com `lastCheckIn` nulo.
- O último check-in vem na mesma consulta da página, com `take: 1`, sem uma consulta por membro.
- Paginação `page`/`pageSize` (padrão 20, máximo 100); `total` reflete o total filtrado. Apenas consulta: situação, e-mail e cadastro não são alterados.

### Cache dos indicadores (RNF11)

- Cache explícito no `ReportsService` (`frequency`, `peakHours` e `inactiveMembers`) via `CACHE_MANAGER` (sem `CacheInterceptor` global), com fallback para o banco quando o Redis estiver indisponível.
- A validação de entrada (`from`, `to`, `date`) e a checagem de papel/posse acontecem antes de consultar o cache, preservando `400` e `403`.
- Chave gerada por `adminIndicatorsKey(user.id, user.role, filters)`, incluindo papel, usuário, identificador do relatório e filtros (`from`, `to`, `date`, `page`, `pageSize`), evitando vazamento de dados entre `admin` e `trainer`.
- TTL de 300 segundos (5 minutos), configurável em milissegundos via `CACHE_TTL_INDICATORS` (padrão `300000`).
- Check-ins novos não invalidam o cache: os indicadores expiram exclusivamente pelo TTL.

## Dependências

- `PrismaService`
- `getSaoPauloLocalDate` de `check-ins` para calcular as datas locais
- `CacheModule` (`CACHE_MANAGER`) e `ConfigService` (`CACHE_TTL_INDICATORS`)
