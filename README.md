# Balcão

Central de chamados da empresa: clientes abrem chamados, um worker faz a triagem por IA em segundo plano (modo `fake` por padrão, sem chave), atendentes assumem, respondem e resolvem, e admins acompanham estatísticas.

- `api/`: API em Express + Prisma + Postgres e worker de triagem (`api/src/jobs/triage-worker.ts`).
- `web/`: front-end em React + Vite.
- `blackbox/`: suíte de testes caixa-preta da API.
- `scripts/`: scripts de ambiente isolado e orquestrador dos gates.

## Como rodar

### Pré-requisitos

- Linux ou macOS
- Docker em execução
- Git
- Node.js LTS (`>= 22`)

### Comandos

- **Subir o ambiente completo** (a partir de um clone limpo ou worktree, idempotente):

```bash
npm run up
```

O comando ativa automaticamente o hook do Git (`.githooks/pre-commit`), instala dependências com `npm ci` (sem alterar `package-lock.json`), sobe um Postgres 16 isolado para a cópia, gera `api/.env` e `web/.env`, executa migrations e seed idempotente, e inicia API, worker e front. Ao final, informa:

- **API:** endereço `http://localhost:<porta>` da cópia
- **Front:** endereço `http://localhost:<porta>` da cópia
- **Banco:** nome da base (`balcao_<hash>`) e connection string com porta dedicada
- **Anexos:** pasta isolada `.balcao/uploads` da cópia
- **Logs:** pasta `.balcao/logs` com saída de API, worker e front

Rodar `npm run up` novamente sem derrubar reaproveita os processos vivos e reexecuta migrations/seed sem erro nem duplicação.

- **Derrubar apenas esta cópia** (encerra API, worker, front e container Postgres da cópia sem afetar outras worktrees):

```bash
npm run down
```

- **Rodar todos os gates (G1–G12):**

```bash
npm run gates
```

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Gates

`npm run gates` executa todas as verificações sem interromper na primeira falha, imprime uma linha por violação no formato `<ID> <arquivo>` (incluindo o nome da dependência em G10) e retorna código diferente de zero em caso de falha.

| ID | Regra | Ferramenta |
|---|---|---|
| G1 | Zero erro de tipo em `api/` e `web/` | `tsc --noEmit` |
| G2 | Lint sem erro e sem warning em `api/` e `web/` (variável/import sem uso, `any` explícito) | ESLint (`eslint.config.mjs`) |
| G3 | Testes unitários da API (`api/src/**/*.test.ts`) passam | Vitest (`--reporter=json --outputFile`) |
| G4 | `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` | dependency-cruiser (`.dependency-cruiser.cjs`) |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | ESLint (`no-restricted-syntax`) |
| G6 | `api/src/services/` não importa `express`, `multer` nem `api/src/http/` (inclusive `import type`) | dependency-cruiser (`tsPreCompilationDeps: true`) |
| G7 | `openai` só é importado em `api/src/integrations/` | dependency-cruiser |
| G8 | `web/` não importa arquivos de `api/` (inclusive `import type`) | dependency-cruiser (`tsPreCompilationDeps: true`) |
| G9 | Nenhum import circular em `api/src/` nem `web/src/` | dependency-cruiser (`circular: true`) |
| G10 | Nenhum arquivo, export (inclusive tipo) ou dependência sem uso em `api/` e `web/` | Knip (`knip.json`) |
| G11 | *(Própria)* `api/src/domain/` não importa outras camadas nem libs de infra (`@prisma/client`, `express`, `openai`) | dependency-cruiser |
| G12 | *(Própria)* Proíbe comentários de supressão (`eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`) em `api/src/` e `web/src/` | Scanner em `scripts/gates.mjs` |

### Motivação e testes das regras próprias

- **G11 (Domínio puro):** durante a refatoração de G4 e G6, erros e tipos compartilhados foram movidos para `api/src/domain/`. Proteger a pureza de `domain/` impede que novos agentes acoplem o núcleo de domínio a Prisma, Express ou serviços.
  - Como testar a violação versionada:
    ```bash
    cp docs/violacoes-proprias/G11-dominio-importa-prisma.ts.modelo api/src/domain/violacao-g11.ts
    npm run gates
    rm -f api/src/domain/violacao-g11.ts
    ```
- **G12 (Zero supressões):** sem esta barreira mecânica, um agente pode "fazer o gate passar" inserindo `eslint-disable` ou `@ts-ignore` em vez de corrigir o problema.
  - Como testar a violação versionada:
    ```bash
    cp docs/violacoes-proprias/G12-supressao-eslint.ts.modelo api/src/services/violacao-g12.ts
    npm run gates
    rm -f api/src/services/violacao-g12.ts
    ```

### Hook de pre-commit

O hook `.githooks/pre-commit` roda automaticamente `node scripts/gates.mjs --only=G1,G2,G5,G12` antes de cada commit, bloqueando erros de tipo, lint, leitura indevida de `env` e supressões. Ele é ativado via `git config core.hooksPath .githooks` na execução de `npm run up`.

## Decisões

### Isolamento de cópias (worktrees)

- Cada cópia recebe um identificador determinístico (`hash` de 8 caracteres do caminho real da worktree).
- `scripts/up.sh` sobe um container Postgres 16 próprio (`balcao-db-<hash>`) com banco próprio (`balcao_<hash>`) em uma porta TCP livre alocada dinamicamente pelo Node.
- API e Vite também recebem portas livres dinâmicas; `api/.env` recebe `CORS_ORIGIN` apontando para a porta do front da cópia e `UPLOAD_DIR` apontando para `.balcao/uploads` dentro da worktree; `web/.env` recebe `VITE_API_URL` e `VITE_PORT` da cópia.
- API, worker e front são iniciados com `child_process.spawn(..., { detached: true })` e seus PIDs ficam em `.balcao/pids/`, garantindo que sobrevivam ao término da subshell e que `scripts/down.sh` encerre exatamente os processos e o container daquela cópia.
- `api/prisma/seed.ts` usa `upsert` para as três contas e verifica existência antes de criar os chamados iniciais, tornando a subida idempotente.

### Correção das violações legadas

- **G2 (`any`):** substituídos todos os `any` explícitos por interfaces de domínio, `unknown` com type guards e `Prisma.TicketWhereInput`.
- **G4 (`http/` → Prisma/repositórios):** criado `api/src/services/container.ts` para compor os serviços e criados `stats-service.ts`/`stats-repository.ts` e `health-service.ts`/`health-repository.ts`; rotas agora falam apenas com `services/`.
- **G5 (`env`):** todas as variáveis de ambiente centralizadas em `api/src/config/env.ts` (Zod) e `web/src/config/env.ts`.
- **G6 (`services/` → `express`/`http/`):** criado `api/src/domain/errors.ts` (`AppError`) e `UploadedFile` em `api/src/domain/ticket.ts`, desacoplando `TicketService` e `AttachmentService` do Express.
- **G7 (`openai`):** removida chamada direta à OpenAI de `api/src/http/routes/tickets.ts`, reutilizando `suggestReply` de `api/src/integrations/ai-client.ts` via `TicketService`.
- **G8 (`web/` → `api/`):** criados tipos próprios do front em `web/src/domain/ticket.ts`.
- **G9 (ciclos):** movido `formatTicketRef` para `api/src/domain/ticket.ts`, quebrando o ciclo `ticket-service.ts` ↔ `notification-service.ts`.
- **G10 (código/deps mortos):** removido `api/src/utils/legacy-sla.ts`, exports sem uso e dependências não utilizadas (`lodash` em `api/`, `axios` em `web/`).

### Documentação para agentes

- O `CLAUDE.md` legado continha comandos inexistentes (`npm run migrate`), caminhos falsos (`api/src/controllers/`, `web/src/store/`) e instruções nocivas (`any`, `kill -9`, `docker compose down -v`, portas fixas).
- Foi substituído por um ponteiro curto para `AGENTS.md`, que passou a ser o índice enxuto (≤ 60 linhas) com apenas comandos, contas, regras de camada e caminhos reais verificados.

## Registro de incidentes

Os erros reais encontrados durante o trabalho com agentes e as mudanças feitas no harness para impedir sua repetição estão documentados em [docs/incidentes.md](docs/incidentes.md).
