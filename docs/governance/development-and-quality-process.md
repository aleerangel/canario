---
doc_id: GOV-006
title: Processo de Desenvolvimento, Qualidade, CI e Agentes da Onda 3
status: approved
normative: true
owner_scope: governance
depends_on:
  - GOV-001
  - ADR-001
  - ADR-002
  - ADR-003
  - ADR-004
  - ADR-005
  - ADR-006
  - PRD-002
  - PRD-003
  - PRD-004
  - DS-001
  - UX-001
  - UX-002
  - DS-002
  - ARC-001
  - DB-001
  - CTR-001
last_updated: 2026-12-28
---

# Processo de Desenvolvimento, Qualidade, CI e Onda 3 (`GOV-006`)

Este documento fecha o **Bloco 5 — Processo de Desenvolvimento, Qualidade e Agentes de Construção**, estabelecendo o fluxo orientado a especificações, a pirâmide de testes/CI em orçamento custo zero e os quatro papéis da **Onda 3** (`AGT-UI-001`, `AGT-BE-001`, `AGT-FE-001`, `AGT-QA-001`) desenhados sob medida para a arquitetura aprovada no Bloco 4.

---

## 1. Fluxo de Desenvolvimento Orientado a Especificações (`GOV-DEV-001`)

Nenhuma linha de código de produto é escrita sem apontar explicitamente para os IDs normativos (`REQ-*`, `BR-*`, `DS-*`, `UX-*`, `MOD-*`, `DB-*`, `CTR-*`) que a autorizam:

1. **Unidade de Entrega (Fatia Vertical em Branch Curta):** Cada tarefa nasce em uma branch curta a partir de `main` (`feat/<fatia>`, `ui/<componente>`, `fix/<escopo>`) acionada por um ***Context Package* por ponteiros** (`GOV-AGT-003`), nunca por instruções verbais soltas.
2. **Sequência Canônica por Fatia (Topologia B — 4 Papéis):**
   - **Etapa 1 — Design System (`AGT-UI-001`, quando necessário):** cria ou evolui tokens em `src/web/styles/tokens.css` e componentes base/primitivos Radix em `src/web/components/ui/`.
   - **Etapa 2 — Domínio e Backend (`AGT-BE-001`):** implementa regras puras em `src/domain/`, migrations Drizzle, rotas Hono RPC + Zod, transações ACID (`DB-TX-001`) e testes unitários + integração Postgres.
   - **Etapa 3 — Frontend e PWA (`AGT-FE-001`):** implementa telas em `src/web/routes/` e `src/web/features/`, além de integração offline (`MOD-009`), consumindo exclusivamente `components/ui/` e tipos Hono RPC e replicando fielmente `docs/design/prototypes/`.
   - **Etapa 4 — Verificação Independente (`AGT-QA-001`):** valida critérios de aceitação, executa testes E2E Playwright (`390px` iPhone e `Desktop`), audita acessibilidade WCAG 2.1 AA e fidelidade visual contra os protótipos.
3. **Protocolo de Fronteira e Bloqueio (`GOV-AGT-004`):**
   - Se `AGT-FE-001` identificar necessidade de componente base ausente ou novo campo de contrato API, **não improvisa**: emite Bloqueio Estruturado direcionando o ajuste pontual para `AGT-UI-001` ou `AGT-BE-001`.
   - Qualquer alteração que toque documentação normativa exige atualização de [`docs/INDEX.md`](../INDEX.md), `python3 scripts/validate-docs.py --strict-approved` e revisão do `doc-guardian` (`AGT-GOV-001`).
4. **Definição de Pronto (*Definition of Done* — DoD):** Um PR só pode ser aprovado pelo decisor humano para merge em `main` quando: (a) todos os 4 portões do CI estiverem verdes; (b) o parecer do `AGT-QA-001` estiver aprovado; (c) commits e descrição do PR estiverem em **Português**.

---

## 2. Estratégia de Testes e Banco de Integração (`GOV-QA-001`)

Para erradicar a regressão silenciosa e a ausência de testes de integração/UI observadas no legado (`AUD-SYN-006`), a verificação opera em **4 camadas complementares**:

| Camada | Ferramenta | Escopo Obrigatório | Execução |
| :--- | :--- | :--- | :--- |
| **1. Estático & Fronteiras** | `tsc --noEmit` + ESLint / Biome + `validate-docs.py` | Tipagem estrita; bloqueio de cores hexadecimais literais fora de `tokens.css`; bloqueio de `font-size < 12px` e `text-overflow: ellipsis` em valores monetários; bloqueio de códigos `REQ-*`/`BR-*`/`AUD-*` na UI; regra de dependência (`src/web` nunca importa `src/server`; `src/domain` zero I/O). | Local + Todo PR |
| **2. Unitário (Domínio Puro)** | **Vitest** (`tests/unit/`) | 100% das regras `BR-001`–`013` em `src/domain/`: aritmética em centavos `BIGINT`, fuso `America/Sao_Paulo`, *Livre para Gastar* 60 dias (`BR-005`), parcelamento com diferença na 1ª parcela (`BR-008`), CDI/IR (`BR-009`), deduplicação e geração de recorrências (`BR-011`). | Local + Todo PR (`< 5 s`) |
| **3. Integração (Banco Real ACID)** | **Vitest + PostgreSQL 16 (Docker)** (`tests/integration/`) | Migrations Drizzle aplicadas do zero; todas as 8 transações ACID (`DB-TX-001`); idempotência (`Idempotency-Key`); lock otimista `409 Conflict`; bloqueios `POCKET_INSUFFICIENT_FREE_BALANCE`, `SALE_TOTAL_BELOW_PAID` e `YIELD_BALANCE_BELOW_CURRENT`; isolamento estrito por `user_id`; garantia de **zero escritas em rotas `GET`** e validação dos índices SARGable (`DB-IDX-001`). | Local (`docker compose`) + Todo PR (service container) |
| **4. UI, A11y & E2E PWA** | **Testing Library + axe-core + Playwright** (`tests/components/`, `tests/e2e/`) | `MoneyInput` em centavos fixos, 6 estados transversais (`UX-SCR-000`), feedback `≤ 50 ms` + trava duplo clique, acessibilidade WCAG 2.1 AA (`role="dialog"`, `htmlFor`, `focus-visible`, `Escape` seguro em exclusões), fluxos críticos em **iPhone `390×844`** e **Desktop `1920×1080`**, modo offline + fila IndexedDB + sincronização (`ADR-005`) e auditoria visual contra `docs/design/prototypes/`. | Local + Todo PR para `main` |

> **Preservação do Free Tier (`ADR-004`):** Todos os testes de integração e E2E no CI rodam contra um container efêmero **`postgres:16`** no GitHub Actions (custo US\$ 0), preservando 100% da cota de *CU-hours* do Neon Postgres Free exclusivamente para ambientes de preview e produção.

---

## 3. Portões de CI em Orçamento Custo Zero (`GOV-CI-001`)

O pipeline de CI em `.github/workflows/ci.yml` (a ser criado no *walking skeleton* do Bloco 6) executa em todo PR direcionado à `main` com **4 jobs obrigatórios** (bloqueando merge em caso de falha):

1. **`docs-and-static`:** `python3 scripts/validate-docs.py --strict-approved`, `tsc --noEmit`, lint de código + regras arquiteturais e anti-improvisação visual (`DS-GOV-001`).
2. **`unit-and-components`:** Vitest em `tests/unit/` e `tests/components/` (incluindo `axe-core` nos primitivos Radix e `MoneyInput`).
3. **`integration-postgres`:** sobe service container `postgres:16`, aplica migrations Drizzle e executa `tests/integration/` (ACID, idempotência, concorrência `409`, isolamento e zero escrita em `GET`).
4. **`build-and-e2e`:** compila o bundle PWA + Worker (`vite build`), verifica orçamento de bundle inicial (protegendo LCP `NFR-PERF-001`) e executa a suíte Playwright (`390px` + Desktop) incluindo cenário offline/reconciliação.

---

## 4. Contratos da Onda 3 de Agentes (`GOV-AGT-W3`)

Seguindo [`ADR-002`](../decisions/ADR-002-progressive-multi-agent-model.md) e a topologia de 4 papéis aprovada pelo decisor humano, a Onda 3 é composta pelas skills abaixo em `.agents/skills/`:

| `role_id` | Skill | `write_scope` Exclusivo | Responsabilidade Única |
| :--- | :--- | :--- | :--- |
| **`AGT-UI-001`** | [`design-system-engineer`](../../.agents/skills/design-system-engineer/SKILL.md) | `src/web/styles/tokens.css`, `src/web/components/ui/**`, `tests/components/ui/**` | Implementar e guardar a integridade de `DS-001`, `DS-002` e `CTR-DS-001` (Tailwind v4 `@theme` + Radix UI WCAG 2.1 AA + `MoneyInput`). |
| **`AGT-BE-001`** | [`backend-domain-engineer`](../../.agents/skills/backend-domain-engineer/SKILL.md) | `src/domain/**`, `src/server/**`, `drizzle/**`, `tests/unit/**`, `tests/integration/**` | Implementar regras puras (`BR-*`), banco Drizzle/Postgres (`DB-001`), API Hono RPC (`CTR-001`), cron e Web Push (`ADR-006`). |
| **`AGT-FE-001`** | [`frontend-pwa-engineer`](../../.agents/skills/frontend-pwa-engineer/SKILL.md) | `src/web/routes/**`, `src/web/features/**`, `src/web/offline/**`, `src/web/lib/**`, `tests/components/features/**` | Implementar telas responsivas únicas (`UX-001`/`UX-002`), replicar fielmente `docs/design/prototypes/` e implementar `MOD-009` (IndexedDB/Outbox). |
| **`AGT-QA-001`** | [`qa-and-ui-auditor`](../../.agents/skills/qa-and-ui-auditor/SKILL.md) | `tests/e2e/**` *(somente-leitura em `src/**`)* | Auditar critérios de aceitação (`REQ-*`), acessibilidade WCAG 2.1 AA, fidelidade visual (`390px` + Desktop) e cenários offline/conflito antes do merge. |

> **Coexistência com Governança, Análise de Mudanças e Orquestração:** `AGT-GOV-000` (`engineering-governance-lead`) e `AGT-GOV-001` (`doc-guardian`) permanecem ativos transversalmente para decisões estruturais, *Exit Gates* e integridade documental. No Pós-MVP, [`change-analyst`](../../.agents/skills/change-analyst/SKILL.md) (`AGT-CHG-001`) atua em modo estritamente somente-leitura sobre `src/**` e `docs/**` para diagnosticar causas-raiz e redigir solicitações de mudança (`docs/changes/CR-NNN-*.md`) antes de qualquer alteração de código. A execução multi-camada é conduzida em conversa limpa por [`slice-orchestrator`](../../.agents/skills/slice-orchestrator/SKILL.md) (`AGT-GOV-002`), invocando sequencialmente apenas os subagentes da Onda 3 necessários (`UI → BE → FE → QA`) com auditoria de `write_scope` e independência do QA.

---

## 5. *Exit Gate* do Bloco 5 (para liberação do Bloco 6)

1. `GOV-006` e as 4 skills da Onda 3 (`AGT-UI-001`, `AGT-BE-001`, `AGT-FE-001`, `AGT-QA-001`) aprovados pelo decisor humano (`status: approved`), catalogados em `docs/INDEX.md` (Bloco 5 → `completed`), validados por `python3 scripts/validate-docs.py --strict-approved` e auditados pelo `doc-guardian`.
2. Critérios 5 e 6 do *Readiness Gate* (`GOV-GATE-001`) cobertos no plano, liberando o **Bloco 6 (Estratégia de Implementação Incremental e *Walking Skeleton*)**.

---

## 6. Gerência de Mudanças de Software e Deploy Pós-MVP (`GOV-SCM-001` / `GOV-POST-MVP-001`)

Após a conclusão das Fatias 0 a 6, **nenhuma alteração em código de produto ocorre por instrução informal de chat**. Toda manutenção, correção ou evolução do Canário 1.0 segue um ciclo formal de **Gerência de Mudanças de Software (SCM)** 100% versionado no repositório Git em `docs/changes/CR-NNN-<slug>.md` (`normative: false`, sem binários de print no Git), com **aprovação humana obrigatória pré-código em 100% dos CRs**:

### Ciclo de Vida Obrigatório de um `CR-NNN` (5 Estágios)
1. **Abertura & Diagnóstico Somente-Leitura (`status: proposed`):** [`change-analyst`](../../.agents/skills/change-analyst/SKILL.md) (`AGT-CHG-001`) lê o código real (`src/**`) e as especificações (`docs/**`) em modo somente-leitura, comprova a **causa-raiz**, mapeia o **impacto e riscos de regressão**, classifica o nível (`1 | 2 | 3`) e registra a **proposta de solução** + critérios de aceitação em `docs/changes/CR-NNN-<slug>.md`. **Para obrigatoriamente** aguardando decisão humana.
2. **Aprovação Humana (*Change Control* → `status: approved`):** o decisor humano revisa, ajusta ou aprova explicitamente o `CR-NNN` **antes** de qualquer edição em `src/**` ou `drizzle/**`. *(O validador `validate-docs.py --strict-approved` bloqueia qualquer CR ainda em `proposed` contra merge em `main`.)*
3. **Atualização Normativa (Níveis 2 e 3):** antes da implementação, mudanças Nível 2 atualizam specs (`PRD-*`/`UX-*`/`DS-*`/`CTR-*`) e mudanças Nível 3 passam por `AGT-GOV-000` com novo `ADR-*` (ou `superseded_by`), validados por `validate-docs.py --strict-approved` e `doc-guardian`.
4. **Implementação Controlada:** branch curta `fix/cr-NNN-<slug>` ou `feat/cr-NNN-<slug>` executada pelos papéis donos da Onda 3 (`AGT-UI/BE/FE-001`, via `slice-orchestrator` em modo CR quando multi-camada) seguindo estritamente o `CR-NNN` aprovado + testes cobrindo a regressão.
5. **Verificação Independente & Fechamento (`status: verified`):** `AGT-QA-001` + os 4 portões do CI (`GOV-CI-001`) verdes → `CR-NNN` atualizado para `status: verified` (com registro de evidências) no mesmo PR de merge para `main`.

### Classificação Proporcional por Nível de Mudança

| Nível | Tipo de Mudança | Papéis e Portões Obrigatórios |
| :--- | :--- | :--- |
| **Nível 1** *(Tático / Bug / Ajuste UI-UX)* | Correção de bug, ajuste de layout/UX ou otimização que **não** altera `BR-*` nem `CTR-*`. | `CR-NNN` (`AGT-CHG-001`) → aprovação humana → execução nos papéis donos (`AGT-UI/BE/FE-001`) + teste de regressão → `AGT-QA-001` + CI verde → `status: verified` no PR para `main`. Não altera documentos normativos. |
| **Nível 2** *(Evolução `1.1+`)* | Nova funcionalidade ou alteração de comportamento/tela/contrato (ex.: itens de `horizon-1.1+`). | `CR-NNN` (`AGT-CHG-001`) → aprovação humana → atualização de spec (`PRD-*`/`UX-*`/`DS-*`/`CTR-*`) + `doc-guardian` → `slice-orchestrator` (`UI → BE → FE → QA`) → `status: verified` no PR para `main`. |
| **Nível 3** *(Estrutural)* | Mudança de stack, provedor, regra contábil central (`BR-*`), processo ou fronteira arquitetural. | `CR-NNN` (`AGT-CHG-001`) + `AGT-GOV-000` (`engineering-governance-lead`) → novo `ADR-*` / revisão `GOV-*` aprovados → execução controlada → `status: verified` no PR para `main`. |

* **Deploy contínuo custo zero (`.github/workflows/deploy.yml`):** todo merge aprovado na `main` cujo workflow `CI Canario 1.0` passe integralmente dispara automaticamente `npm run db:migrate` (Neon Postgres São Paulo, idempotente), `npm run build` e `npx wrangler deploy` (Cloudflare Workers + Cron Triggers `ADR-006`), com trava de concorrência (`cancel-in-progress: false`) e suporte a execução manual (`workflow_dispatch`).
