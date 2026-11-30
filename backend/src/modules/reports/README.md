# Módulo `reports`

## Responsabilidade

RF15: indicadores de frequência da academia por dia e por mês. Somente administradores acessam e nenhum registro individual de check-in sai do banco.

## Rotas

- `GET /api/v1/reports/frequency` — totais de check-ins por dia e por mês.

## Regras de negócio

- Apenas `admin` acessa; `trainer` e `member` recebem `403`.
- `from` e `to` são opcionais, no formato `YYYY-MM-DD` em `America/Sao_Paulo`, e inclusivos.
- Sem período, considera os últimos 30 dias locais, incluindo hoje.
- `from` maior que `to` ou data fora do calendário retorna `400`.
- A agregação diária usa `prisma.checkIn.groupBy` por `localDate`; o total mensal reduz os totais diários em memória, sem trazer check-ins individuais.
- Cada item de `daily` tem `period` (`YYYY-MM-DD`) e `total`; cada item de `monthly` tem `period` (`YYYY-MM`) e `total`.

## Dependências

- `PrismaService`
- `getSaoPauloLocalDate` de `check-ins` para calcular a data local padrão
