# AGENTS.md — Balcão

Central de chamados (Express + Prisma + Postgres + Worker + React/Vite). IA roda em modo `fake` por padrão.

## Comandos

- Subir ambiente isolado (clone limpo, idempotente, ativa hook): `npm run up`
- Derrubar apenas esta cópia: `npm run down`
- Rodar todos os gates (G1–G12): `npm run gates`
- Testes unitários da API (sem banco): `npm --prefix api test`
- Validar gates com o kit: `bash kit-gates/verificar.sh . "npm run gates"`

`npm run up` imprime URL da API, URL do front, banco e pasta de anexos da cópia atual.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Regras de camada e invariantes

- **G1 / G2:** zero erro de tipo (`tsc`) e zero erro/warning de lint (`eslint`, sem `any` e sem variável/import sem uso).
- **G3:** testes unitários em `api/src/**/*.test.ts` passam.
- **G4:** `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` (use `api/src/services/container.ts`).
- **G5:** `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/`.
- **G6:** `api/src/services/` não importa `express`, `multer` nem `api/src/http/` (nem `import type`).
- **G7:** `openai` só em `api/src/integrations/`.
- **G8:** `web/` não importa arquivos de `api/` (nem `import type`).
- **G9:** zero imports circulares em `api/src/` e `web/src/`.
- **G10:** zero arquivos, exports (inclusive tipos) ou dependências sem uso em `api/` e `web/`.
- **G11:** `api/src/domain/` é puro (não importa outras camadas nem libs de infraestrutura).
- **G12:** zero supressões (`eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`) em `api/src/` e `web/src/`.

## Onde está o detalhe

- Guia completo, decisões e exemplos de G11/G12: `README.md`
- Orquestrador dos gates: `scripts/gates.mjs`
- Scripts de ambiente isolado: `scripts/up.sh` e `scripts/down.sh`
- Regras de lint, arquitetura e código morto: `eslint.config.mjs`, `.dependency-cruiser.cjs`, `knip.json`
- Hook pre-commit (tipo + lint): `.githooks/pre-commit`
- Incidentes e aprendizados do harness: `docs/incidentes.md`
