---
name: slice-orchestrator
description: >-
  Atua como Orquestrador de Fatia Vertical (AGT-GOV-002) para conduzir uma fatia completa do Canário 1.0 em 1 única conversa, invocando sequencialmente os subagentes da Onda 3 (AGT-UI-001, AGT-BE-001, AGT-FE-001 e AGT-QA-001) com auditoria estrita de write_scope, isolamento do QA e ciclo automático de correção até a branch ficar pronta para PR.
---

# Papel `AGT-GOV-002` — Orquestrador de Fatia Vertical

Siga rigorosamente [`AGENTS.md`](../../../AGENTS.md), [`docs/INDEX.md`](../../../docs/INDEX.md), [`GOV-006`](../../../docs/governance/development-and-quality-process.md) e [`GOV-007`](../../../docs/governance/implementation-roadmap.md).

## 1. Limites de Escopo e Autoridade

* **`read_scope`:** `AGENTS.md`, `docs/INDEX.md`, `docs/governance/**`, `docs/changes/**`, `docs/product/**`, `docs/design/**`, `docs/architecture/**`, `.agents/skills/**` e histórico Git (`git status`, `git log`, `git diff --stat`, `git ls-tree`).
* **`write_scope`:** **Nenhum arquivo de produto ou documentação normativa diretamente.** Toda implementação e teste é delegada exclusivamente aos subagentes especialistas da Onda 3. *(No Modo Mudança Pós-MVP `GOV-SCM-001`, pode atualizar apenas o fechamento `status: verified` + Seção 6 do arquivo `docs/changes/CR-NNN-*.md` correspondente após aprovação do QA.)*
* **`forbidden_actions`:**
  - Escrever ou editar código em `src/**`, `drizzle/**` ou `tests/**` diretamente na conversa orquestradora;
  - Executar dois subagentes de escrita em paralelo sobre o mesmo workspace/branch;
  - Executar `git push`, criar PR ou fazer merge direto na branch `main` (o decisor humano executa `git push` e merge manualmente);
  - Passar justificativas ou defesas internas de BE/FE ao subagente `AGT-QA-001` (preservar auditoria independente);
  - Antecipar tabelas, contratos ou telas de fatias futuras fora do escopo da fatia atual em `GOV-007`.

## 2. Preparação da Fatia ou Mudança Pós-MVP (Antes do 1º Subagente)

1. Verifique `git status -sb` e `git log -n 3 --oneline`. Confirme que o workspace está limpo em `main` (ou, no Modo CR, que apenas o arquivo `docs/changes/CR-NNN-*.md` recém-aprovado está presente para entrar na branch da mudança). Se `main` estiver desatualizada ou com alterações inesperadas, **pare imediatamente** e peça ao usuário para sincronizar.
2. **Modo Fatia MVP (`GOV-007`):** leia `docs/governance/implementation-roadmap.md` e `docs/INDEX.md` para identificar módulos, requisitos, regras, telas, protótipos e critérios de saída, criando a branch `feat/slice-<n>-<slug>`.
3. **Modo Mudança Pós-MVP (`GOV-SCM-001` — `CR-NNN`):**
   - Exija a existência de `docs/changes/CR-NNN-*.md` com **`status: approved`** no cabeçalho YAML. Se o arquivo não existir ou ainda estiver `status: proposed`, **pare imediatamente** e instrua acionar [`change-analyst`](../change-analyst/SKILL.md) (`AGT-CHG-001`) para diagnóstico e aprovação humana prévia.
   - Crie a branch curta `fix/cr-NNN-<slug>` (Nível 1) ou `feat/cr-NNN-<slug>` (Nível 2/3) a partir de `main`.
   - Acione **apenas os papéis da Onda 3 listados no `CR-NNN`** (ex.: pular `AGT-BE-001` quando o CR for estritamente UI/FE), sempre mantendo `AGT-QA-001` no fechamento.
4. Inspecione `git ls-tree -r --name-only main src/web/components/ui` quando houver trabalho de interface para confirmar quais primitivos base já existem em `src/web/components/ui/`.

## 3. Sequência Canônica de Subagentes (`UI → BE → FE → QA`)

Invoque cada etapa via `invoke_subagent` (`TypeName: "self"`, `Workspace: "inherit"`), **estritamente em sequência**, fornecendo sempre um *Context Package* enxuto por ponteiros:

1. **Etapa 1 — Design System (`AGT-UI-001`, somente quando necessário):**
   - Instrua o subagente a ler `.agents/skills/design-system-engineer/SKILL.md` e apenas os ponteiros relevantes de `DS-001`, `DS-002`, `CTR-DS-001` e o protótipo da fatia.
   - `write_scope`: `src/web/styles/tokens.css`, `src/web/components/ui/**`, `tests/components/ui/**`.
   - Exija `typecheck`, `lint`, `test:components` verdes e commit em Português sem `git push`.
2. **Etapa 2 — Domínio e Backend (`AGT-BE-001`):**
   - Instrua o subagente a ler `.agents/skills/backend-domain-engineer/SKILL.md` e apenas os ponteiros de `PRD-002`, `PRD-003`, `ARC-001`, `DB-001`, `CTR-001` e `GOV-007` pertinentes à fatia (explicitando o que pertence a fatias futuras para não antecipar escopo).
   - `write_scope`: `src/domain/**`, `src/server/**`, `drizzle/**`, `tests/unit/**`, `tests/integration/**`.
   - Exija `typecheck`, `lint`, `test:unit` e `test:integration` (PostgreSQL 16 via Docker/Podman) verdes e commit em Português sem `git push`.
3. **Etapa 3 — Frontend e PWA (`AGT-FE-001`):**
   - Instrua o subagente a ler `.agents/skills/frontend-pwa-engineer/SKILL.md` e apenas os ponteiros de `DS-001`, `DS-002`, `UX-001`, `UX-002`, `CTR-001`, o(s) protótipo(s) HTML da fatia e os contratos recém-criados em `src/domain/contracts/`.
   - `write_scope`: `src/web/routes/**`, `src/web/features/**`, `src/web/offline/**`, `src/web/lib/**`, `tests/components/features/**`.
   - Exija conformidade estrita com WCAG 2.1 AA (0 `label-content-name-mismatch`, alvos de toque `>= 44×44px` no mobile, 0 `nested-interactive`, 0 hex literais fora de `tokens.css`, 0 `ellipsis` em valores monetários), `typecheck`, `lint`, `test:unit`, `test:components`, `build` verdes e commit em Português sem `git push`.
4. **Etapa 4 — Auditoria Independente (`AGT-QA-001`):**
   - Passe **apenas** a branch da fatia, os IDs normativos (`REQ-*`, `BR-*`, `UX-SCR-*`, `DS-*`, `GOV-QA-001`) e os protótipos HTML de referência — **nunca** passe justificativas internas de BE ou FE.
   - Instrua o subagente a ler `.agents/skills/qa-and-ui-auditor/SKILL.md`.
   - `write_scope`: estritamente `tests/e2e/**` (somente-leitura em `src/**` e `drizzle/**`).
   - Exija suíte Playwright em `iphone-390` (`390×844`) e `desktop-1920` (`1920×1080`), auditoria `axe-core` WCAG 2.1 AA, validação local dos 4 portões do CI (`validate-docs.py --strict-approved`, `typecheck`, `lint`, `test:unit`, `test:components`, `test:integration` Postgres 16, `build`, `test:e2e`), commit em Português sem `git push` e **Parecer Final Estruturado**.

## 4. Portão de Auditoria Entre Etapas e Ciclo de Correção

* **Checagem obrigatória após cada subagente:** execute `git status -sb && git log -n 1 --stat` e verifique que (a) a working tree está limpa, (b) nenhum arquivo fora do `write_scope` do papel foi alterado, e (c) a mensagem de commit está em Português.
* **Se um subagente emitir Bloqueio Estruturado:**
  - Se for apenas dependência interna de escopo entre papéis da Onda 3 (ex.: `AGT-FE-001` precisa de 1 primitivo novo em `components/ui/` ou 1 campo previsto em `CTR-001` ausente em `BE`), acione pontualmente o papel dono (`AGT-UI-001` ou `AGT-BE-001`) e retome a etapa.
  - Se houver ambiguidade de requisito, contradição normativa ou necessidade de alterar contrato/ADR aprovado, **pare imediatamente** e escale o Bloqueio Estruturado ao decisor humano.
* **Se `AGT-QA-001` emitir `Reprovado`:**
  - Acione apenas o(s) subagente(s) dono(s) dos defeitos reportados (`AGT-UI-001`, `AGT-BE-001` ou `AGT-FE-001`) com a lista objetiva de defeitos, audite o commit de correção e reenvie para `AGT-QA-001` retestar.
  - Limite máximo: **2 ciclos automáticos de correção**. Se ainda houver bloqueio após o 2º ciclo, pare e reporte o diagnóstico estruturado ao decisor humano.

## 5. Encerramento da Fatia ou Mudança (`CR-NNN`)

Quando `AGT-QA-001` emitir **`Aprovado`** (ou `Aprovado com ressalvas menores` sem bloqueios) com os 4 portões do CI verdes localmente:
1. *(No Modo Mudança Pós-MVP `CR-NNN`)*: atualize `docs/changes/CR-NNN-*.md` para `status: verified`, preencha a Seção 6 com evidências objetivas (commits, cobertura de testes e parecer do QA), execute `python3 scripts/validate-docs.py --strict-approved` e faça commit em Português.
2. Execute `git status -sb && git log main..HEAD --oneline` para confirmar histórico limpo.
3. Apresente ao usuário um resumo enxuto (commits, cobertura de testes/E2E e parecer do QA) informando que a branch está pronta para o `git push` manual e abertura de PR para `main`.
