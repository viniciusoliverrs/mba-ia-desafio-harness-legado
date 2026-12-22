# Registro de incidentes do harness

Cada entrada documenta um erro real ocorrido durante o desenvolvimento com agentes neste repositório e a mudança permanente feita no harness para impedir sua repetição.

---

## 1. Relatório JSON do Vitest gravado em disco e arquivo oculto na saída do gate G3

- **Commit:** `ed3c90f`
- **O que aconteceu:** ao executar `bash kit-gates/verificar.sh . "npm run gates"`, a violação `G03-teste-falhando` falhou com `sem o arquivo`. O agente assumiu que `vitest run --reporter=json` imprimia o JSON no `stdout`; no Vitest 5, porém, o reporter gravou o relatório em `api/.vitest/json/output.json` e imprimiu apenas o caminho no `stdout`. Como o parser não encontrou JSON, caiu no fallback genérico `G3 api/src` (sem o nome do arquivo de teste) e ainda deixou `api/.vitest/` sujando o `git status`.
- **Mudança no harness:** `scripts/gates.mjs` passou a invocar o Vitest com `--reporter=json --outputFile=<arquivo temporário em os.tmpdir()>`, ler o relatório diretamente desse arquivo e removê-lo no `finally`. Assim, todo teste quebrado reporta exatamente `G3 <caminho-do-teste>` e nunca cria arquivos rastreáveis dentro do repositório.

---

## 2. Processos iniciados com `nohup ... &` encerrados ao término da subshell de `up.sh`

- **Commit:** `2f220b6`
- **O que aconteceu:** após implementar `scripts/up.sh` usando `nohup ... &` em subshells, a primeira subida de `copia-a` parecia bem-sucedida, mas ao encerrar o processo pai da subshell os processos de API, worker e front eram finalizados em conjunto. Quando a suíte `blackbox/` rodou contra `copia-a`, todas as requisições falharam com `ECONNREFUSED`.
- **Mudança no harness:** `scripts/up.sh` passou a iniciar API, worker e front através de `spawn_detached` usando `child_process.spawn(..., { detached: true, stdio: ['ignore', out, out] }).unref()` (portável entre Linux e macOS), garantindo sessão independente da subshell. Em paralelo, `scripts/down.sh` passou a encerrar o grupo de processos (`kill -- -$pid`) antes de derrubar o container Postgres da cópia.

---

## 3. Flag `--env-file=.env` interceptada pelo `node -e` no helper `spawn_detached`

- **Commit:** `cab6b68`
- **O que aconteceu:** logo após migrar o startup para `spawn_detached` via `node -e`, a subida da API falhou imediatamente com `node: .env: not found`. O agente passou `"$@"` diretamente após o script inline sem o separador `--`, fazendo o próprio binário `node` interpretar `--env-file=.env` (destinado ao `tsx`) como uma flag sua.
- **Mudança no harness:** adicionado o separador `--` antes dos argumentos posicionais em `node -e '...' -- "$cwd" "$log_file" "$pid_file" "$@"` dentro de `scripts/up.sh`, impedindo que flags dos processos filhos sejam consumidas pelo Node pai.
