# Módulo `staff`

## Responsabilidade

RF02: cadastro e listagem de instrutores e administradores, feitos pelo admin.

## Rotas

- `GET /api/v1/staff` — lista administradores e instrutores (somente admin)
- `POST /api/v1/staff` — cadastra instrutor ou administrador (somente admin)

## Regras de negócio

- A listagem é ordenada por nome e traz `id`, `name`, `email`, `role` e `status` de cada pessoa; o hash da senha nunca é retornado.
- E-mail único e normalizado; conflito devolve 409 com `code: "CONFLICT"`.
- Papel e situação vêm do DTO validado; a senha é gravada como hash pelo `PasswordService`.

## Dependências

- `PasswordModule` (auth) para hash de senha
- `PrismaService`
- DTO colocalizado em `dto/`

## Fora do escopo

Edição de staff, autenticação e gestão de membros.
