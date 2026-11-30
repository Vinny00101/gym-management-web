# Módulo `reports`

## Responsabilidade

RF15 e RF16: indicadores de frequência da academia e lista de membros ativos sem frequência recente. Nenhum registro individual de check-in sai do banco nos indicadores.

## Rotas

- `GET /api/v1/reports/frequency` — totais de check-ins por dia e por mês.
- `GET /api/v1/reports/inactive-members` — membros ativos sem check-in nos últimos 30 dias.

## Regras de negócio

### Frequência (RF15)

- Apenas `admin` acessa; `trainer` e `member` recebem `403`.
- `from` e `to` são opcionais, no formato `YYYY-MM-DD` em `America/Sao_Paulo`, e inclusivos.
- Sem período, considera os últimos 30 dias locais, incluindo hoje.
- `from` maior que `to` ou data fora do calendário retorna `400`.
- A agregação diária usa `prisma.checkIn.groupBy` por `localDate`; o total mensal reduz os totais diários em memória, sem trazer check-ins individuais.
- Cada item de `daily` tem `period` (`YYYY-MM-DD`) e `total`; cada item de `monthly` tem `period` (`YYYY-MM`) e `total`.

### Membros sem frequência (RF16/RD04)

- `admin` vê todos os membros; `trainer` vê apenas os membros com `instructorId` igual ao seu. `member` recebe `403`.
- Sem frequência é o membro ativo sem check-in a partir de hoje menos 30 dias em `America/Sao_Paulo`; o último check-in precisa ser anterior a essa data.
- O filtro de posse e o corte de 30 dias ficam no `where` do Prisma. Membros sem nenhum check-in também entram, com `lastCheckIn` nulo.
- O último check-in vem na mesma consulta da página, com `take: 1`, sem uma consulta por membro.
- Paginação `page`/`pageSize` (padrão 20, máximo 100); `total` reflete o total filtrado. Apenas consulta: situação, e-mail e cadastro não são alterados.

## Dependências

- `PrismaService`
- `getSaoPauloLocalDate` de `check-ins` para calcular as datas locais
