# Módulo `workout-plans`

## Responsabilidade

RF08–RF12 e RF19: criação, listagem e alteração de planos de treino com divisões e exercícios pelo instrutor, e consulta do plano atual pelo membro.

## Rotas

- `GET /api/v1/workout-plans` — lista planos, com `search`, `page` e `pageSize` (admin vê todos; trainer, os que criou)
- `GET /api/v1/workout-plans/:planId` — plano completo, com observações e membros (admin ou trainer criador)
- `POST /api/v1/workout-plans` — cria um plano, sem membros (somente trainer)
- `POST /api/v1/workout-plans/:planId/assign` — atribui o plano a um membro; pode ser repetido para vários (somente trainer criador)
- `GET /api/v1/members/:memberId/workout-plan` — consulta o treino atual (member ou trainer responsável)
- `PATCH /api/v1/workout-plans/:planId` — edita plano (somente trainer)
- `POST /api/v1/workout-plans/:planId/divisions` — adiciona uma divisão (somente trainer)
- `POST /api/v1/workout-plans/:planId/divisions/:divisionId/exercises` — adiciona um exercício (somente trainer)
- `GET /api/v1/workout-plans/:planId/events` — histórico de alterações do plano (admin ou trainer criador)

## Regras de negócio

- A criação inicial pode conter divisões; este módulo permite adicionar divisões e exercícios sem alterar `User.activePlanId`.
- A atribuição atualiza `User.activePlanId` em transação; reatribuir o mesmo plano não gera nova escrita.
- A data da atribuição atual é armazenada em `User.activePlanAssignedAt` e retornada junto ao treino atual.
- Ao enviar `divisions`, a lista substitui as divisões existentes; IDs enviados são preservados e divisões omitidas são removidas. Em cada divisão, `exercises` omitido preserva os exercícios atuais e uma lista enviada substitui o conjunto, preservando IDs enviados.
- A edição é atômica e não altera `User.activePlanId`.
- O plano pertence ao instrutor que o criou e pode ser compartilhado: vários membros podem ter o mesmo `activePlanId`. Editar o plano muda o treino de todos eles.
- Só o criador edita e atribui o plano, e apenas a membros sob sua responsabilidade — checagem no service (RNF07/RD06).
- Na listagem e no detalhe, o trainer vê apenas os membros associados a ele.
- Excluir um membro não exclui o plano.
- Divisões e exercícios são validados pelo DTO colocalizado em `dto/`.

### Histórico de alterações (RF18/RD06)

- Cada criação, edição, inclusão de divisão ou exercício e atribuição grava um `PlanChangeEvent` na mesma transação da alteração; se a alteração falhar, o evento também não fica.
- A atribuição só gera evento quando o plano realmente passa a ser o ativo do membro; reatribuir o mesmo plano não grava nada.
- Os eventos usam `action` (`created`, `updated`, `divisionAdded`, `exerciseAdded`, `assigned`), em inglês como os demais campos da API.
- `admin` consulta qualquer plano; `trainer` só consulta planos que criou; `member` recebe `403`; plano inexistente retorna `404`.
- `memberId` indica quem recebeu o plano em `assigned`; é nulo nas demais ações.
- O histórico é somente leitura: não há rota para editar ou apagar eventos.
- A resposta traz `items` e `total`, ordenados por `createdAt asc, id asc`. Eventos anteriores à migração não são reconstruídos.

### Cache do treino atual (RNF11/RD06/RD11)

- Cache explícito no `WorkoutPlanService.findCurrent` via `CACHE_MANAGER` (sem `CacheInterceptor` global), com fallback para o banco quando o Redis estiver indisponível.
- A verificação de existência do membro e posse (`OwnershipService.assertCanAccessMember`) ocorre antes de qualquer leitura ou escrita em cache; nenhuma resposta em cache é entregue sem checar quem está pedindo.
- Chave gerada por `currentPlanKey(user.id, user.role, member.id)` (`workout-plans:current:user:<userId>:role:<role>:member:<memberId>`), separando usuário, papel e membro consultado.
- TTL configurável por `CACHE_TTL_WORKOUT_PLAN` em milissegundos (padrão `60000` = 60 segundos).
- Pontos de invalidação (após sucesso da operação):
  - `WorkoutPlanService.assign`: invalida as chaves do membro e do instrutor quando o plano ativo muda.
  - `WorkoutPlanService.update`: invalida as chaves de todos os membros que usam o plano e de seus instrutores quando há alteração.
  - `WorkoutPlanService.addDivision`: idem.
  - `WorkoutPlanService.addExercise`: idem.
  - `MembersService.assignTrainer`: invalida as chaves do membro, do instrutor anterior e do novo instrutor.

## Dependências

- `IdentityModule` (`OwnershipService`)
- `PrismaService`
- `CacheModule` (`CACHE_MANAGER`) e `ConfigService` (`CACHE_TTL_WORKOUT_PLAN`)

## Fora do escopo

Check-ins (RF13–RF14) e relatórios (RF15–RF18), que terão módulos próprios.
