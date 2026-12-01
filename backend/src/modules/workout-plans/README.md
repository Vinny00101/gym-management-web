# Módulo `workout-plans`

## Responsabilidade

RF08–RF12: criação e alteração de planos de treino com divisões e exercícios pelo instrutor, e consulta do plano atual pelo membro.

## Rotas

- `POST /api/v1/workout-plans` — cria um plano (somente trainer)
- `POST /api/v1/workout-plans/:planId/assign` — atribui plano ao membro (somente trainer)
- `GET /api/v1/members/:memberId/workout-plan` — consulta o treino atual (member ou trainer responsável)
- `PATCH /api/v1/workout-plans/:planId` — edita plano (somente trainer)
- `POST /api/v1/workout-plans/:planId/divisions` — adiciona uma divisão (somente trainer)
- `POST /api/v1/workout-plans/:planId/divisions/:divisionId/exercises` — adiciona um exercício (somente trainer)
- `GET /api/v1/workout-plans/:planId/events` — histórico de alterações do plano (admin ou trainer responsável)

## Regras de negócio

- A criação inicial pode conter divisões; este módulo permite adicionar divisões e exercícios sem alterar `User.activePlanId`.
- A atribuição atualiza `User.activePlanId` em transação; reatribuir o mesmo plano não gera nova escrita.
- A data da atribuição atual é armazenada em `User.activePlanAssignedAt` e retornada junto ao treino atual.
- Ao enviar `divisions`, a lista substitui as divisões existentes; IDs enviados são preservados e divisões omitidas são removidas. Em cada divisão, `exercises` omitido preserva os exercícios atuais e uma lista enviada substitui o conjunto, preservando IDs enviados.
- A edição é atômica e não altera `User.activePlanId`.
- O instrutor só pode criar plano para membros sob sua responsabilidade — checagem de posse no service (RNF07/RD11).
- Divisões e exercícios são validados pelo DTO colocalizado em `dto/`.

### Histórico de alterações (RF18/RD06)

- Cada criação, edição, inclusão de divisão ou exercício e atribuição grava um `PlanChangeEvent` na mesma transação da alteração; se a alteração falhar, o evento também não fica.
- A atribuição só gera evento quando o plano realmente passa a ser o ativo do membro; reatribuir o mesmo plano não grava nada.
- Os eventos usam `action` (`created`, `updated`, `divisionAdded`, `exerciseAdded`, `assigned`), em inglês como os demais campos da API.
- `admin` consulta qualquer plano; `trainer` só consulta planos de membros associados a ele; `member` recebe `403`; plano inexistente retorna `404`.
- O histórico é somente leitura: não há rota para editar ou apagar eventos.
- A resposta traz `items` e `total`, ordenados por `createdAt asc, id asc`. Eventos anteriores à migração não são reconstruídos.

### Cache do treino atual (RNF11/RD06/RD11)

- Cache explícito no `WorkoutPlanService.findCurrent` via `CACHE_MANAGER` (sem `CacheInterceptor` global), com fallback para o banco quando o Redis estiver indisponível.
- A verificação de existência do membro e posse (`OwnershipService.assertCanAccessMember`) ocorre antes de qualquer leitura ou escrita em cache; nenhuma resposta em cache é entregue sem checar quem está pedindo.
- Chave gerada por `currentPlanKey(user.id, user.role, member.id)` (`workout-plans:current:user:<userId>:role:<role>:member:<memberId>`), separando usuário, papel e membro consultado.
- TTL configurável por `CACHE_TTL_WORKOUT_PLAN` em milissegundos (padrão `60000` = 60 segundos).
- Pontos de invalidação (após sucesso da operação):
  - `WorkoutPlanService.assign`: invalida as chaves do membro e do instrutor quando o plano ativo muda.
  - `WorkoutPlanService.update`: invalida as chaves do membro e do instrutor quando há alteração no plano.
  - `WorkoutPlanService.addDivision`: invalida as chaves do membro e do instrutor.
  - `WorkoutPlanService.addExercise`: invalida as chaves do membro e do instrutor.
  - `MembersService.assignTrainer`: invalida as chaves do membro, do instrutor anterior e do novo instrutor.

## Dependências

- `IdentityModule` (`OwnershipService`)
- `PrismaService`
- `CacheModule` (`CACHE_MANAGER`) e `ConfigService` (`CACHE_TTL_WORKOUT_PLAN`)

## Fora do escopo

Check-ins (RF13–RF14) e relatórios (RF15–RF18), que terão módulos próprios.
