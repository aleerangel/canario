---
doc_id: GOV-007
title: Estratégia de Implementação Incremental, Fatias Verticais e Readiness Gate
status: approved
normative: true
owner_scope: governance
depends_on:
  - GOV-001
  - GOV-006
  - ADR-003
  - ADR-004
  - ADR-005
  - ADR-006
  - PRD-001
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
last_updated: 2026-12-27
---

# Estratégia de Implementação Incremental e *Readiness Gate* (`GOV-007`)

Este documento conclui o **Bloco 6 — Estratégia de Implementação Incremental e *Readiness Gate***, definindo a ordem de entrega por fatias verticais do Canário 1.0 e registrando a verificação formal dos 6 critérios de prontidão de [`GOV-001`](./engineering-foundation.md) (`GOV-GATE-001`).

---

## 1. Roteiro Incremental por Fatias Verticais (`GOV-ROAD-001`)

Toda fatia segue a sequência canônica da Onda 3 definida em [`GOV-006`](./development-and-quality-process.md) (`AGT-UI-001` → `AGT-BE-001` → `AGT-FE-001` → `AGT-QA-001`), em branches curtas integradas à `main` apenas com os 4 portões do CI verdes e aprovação humana:

| Fatia | Escopo Funcional e Técnico | Módulos / Requisitos | Critério Objetivo de Saída |
| :--- | :--- | :--- | :--- |
| **Fatia 0** *(Piloto / Walking Skeleton)* | Scaffold Vite + React 19 + TanStack + Hono RPC + Drizzle + `docker-compose` (`postgres:16`) + CI (`GOV-CI-001`); `tokens.css` + primitivos Radix + `MoneyInput` + Shell responsivo único (`390px`/Desktop); Google OAuth *allowlist* (`/entrar`) e `/configuracoes`; 1º deploy custo zero (Cloudflare Workers + Neon SP). | `MOD-001`, `REQ-001`, `REQ-002`, `DS-001`, `DS-002`, `UX-IA-001/002` | Login Google real funcionando no Cloudflare + Neon SP, 4 portões do CI verdes, Shell validado em `390×844` e `1920×1080` sem violações `axe-core`. |
| **Fatia 1** | Contas por papel, *Bater Saldo*, *Caixinha de Contas* (`ExpenseReservation` + bloqueio `BR-004`), Caixinhas de Meta/Reserva + CDI/Rendimentos, Patrimônio (`/carteira`), Livro-Razão, Fluxo Único de Lançamento (`+`), Extrato (`/extrato`) paginado por cursor, ações em lote e exportação PDF no cliente. | `MOD-002`, `MOD-003`, `REQ-005`–`007`, `REQ-009`, `REQ-015`, `BR-001`–`004`, `BR-009`, `BR-012` | ACID Postgres comprovado, `MoneyInput` em centavos fixos, PDF respeitando filtros ativos e fidelidade visual a `02-extract.html` e `03-wallet.html`. |
| **Fatia 2** | `GET /api/v1/dashboard` consolidado (CTEs SQL, zero escrita em leitura), Card Retrátil de Pendências (`REQ-016`), *Livre para Gastar* 60 dias (`BR-005`), filtro de escopo (`Todos \| Pessoal \| Comercial`), Resumo Mensal, **Entradas e Despesas por Categoria**, Evolução `6m \| 12m` e Radar com ações em lote. | `MOD-006`, `REQ-003`, `REQ-004`, `REQ-016`, `BR-005`, `BR-013` | `p95 ≤ 500 ms`, 100% dos cenários de `BR-005` (saudável e déficit/gargalo) cobertos em testes unitários/E2E e fidelidade a `01-dashboard.html`. |
| **Fatia 3** | Cartões de crédito, parcelamento com diferença de centavos na 1ª parcela (`BR-008`), faturas por competência (`YYYY-MM`), estorno no cartão, pagamento integral/itens/parcial genérico (`InvoicePayment`), reserva de fatura e *Wallet* empilhada em `/painel` e `/carteira/cartoes`. | `MOD-004`, `REQ-008`, `BR-008`, `BR-013` | Zero perda de compra ao editar `due_day`, quitação parcial sem duplicidade e fidelidade a `04-credit-cards.html`. |
| **Fatia 4** | Categorias (`both`), Tetos de Despesa e Metas de Dinheiro Guardado (R\$ ou `%` da Receita Prevista), recorrências com materialização ≥ 60 dias (`BR-011`) e folha de sugestão de distribuição (`allocation_rules` em `UX-FLOW-001`). | `MOD-005`, `REQ-010`, `REQ-011`, `BR-010`, `BR-011` | Propagação de edição/pausa preservando `paid`, execução atômica das sugestões de distribuição e fidelidade a `05-planning.html`. |
| **Fatia 5** | Comercial enxuto: Catálogo, Clientes, Vendas à vista/fiado (criação/edição/amortização ACID com trava `BR-007`) e Raio-X Comercial em regime de caixa (`/comercial*`). | `MOD-007`, `REQ-012`, `REQ-013`, `BR-006`, `BR-007` | Bloqueio `SALE_TOTAL_BELOW_PAID` testado no banco, zero campos descartados (estoque/WhatsApp/Pix) e fidelidade a `06-commercial.html`. |
| **Fatia 6** | Motor Offline iOS PWA completo (Service Worker + IndexedDB cache + *Outbox Queue* FIFO + *Foreground Sync* + resolução explícita `409 Conflict`), Retrospectiva *Wrapped* (`/retrospectiva`), Central de Notificações + Web Push VAPID (`crypto.subtle`) e Cron Triggers (`08:00 BRT` e `09:30 BRT` CDI SGS). | `MOD-008`, `MOD-009`, `REQ-013`, `REQ-014`, `ADR-005`, `ADR-006`, `NFR-PLAT-002/003`, `NFR-REL-002` | Ciclo offline → fila → reconexão → `409` validado em Playwright, Web Push funcionando com app fechado (iOS PWA/Desktop), Cron CDI com fallback e fidelidade a `07-wrapped-notifications-settings-login.html`. |
| **Pós-MVP** *(Fora do MVP)* | Especificação detalhada do ETL e migração idempotente dos dados reais do sistema legado para o esquema limpo do Canário 1.0, com backup integral e reconciliação de 100% dos saldos históricos antes do *cutover*. | `NFR-MIG-001`, `NFR-MIG-002` | Reconciliação contábil 100% zerada por conta e validação em uso real antes da virada. |

---

## 2. Escopo Fechado da Fatia 0 (*Walking Skeleton* Piloto) (`GOV-ROAD-002`)

A **Fatia 0** valida o encadeamento real dos 4 papéis da Onda 3 antes de escalar para os módulos financeiros:

1. **Bootstrap & Design System (`AGT-UI-001`):** estrutura base `tokens.css` (`DS-001`), primitivos Radix (`Dialog`/`Sheet`, `Popover`, `Select`, `Tabs`, `Checkbox`, `Switch`), `Button` (com trava duplo clique `≤ 50 ms`), `MoneyInput` (centavos fixos), `Toast` com barra regressiva, `OfflineStatusBanner`, Shell responsivo único (Barra Inferior Mobile `390px` + Sidebar Desktop `232px` com `safe-area-inset`) e testes `tests/components/ui/` + `axe-core`.
2. **Infraestrutura, Banco e Auth (`AGT-BE-001`):** scaffold Vite + Hono RPC + Drizzle + `docker-compose.yml` (`postgres:16`) + `.github/workflows/ci.yml` (`GOV-CI-001`), tabelas `users`, `sessions`, `idempotency_keys` (`DB-001`), Google OAuth 2.0 com *allowlist* (`ALLOWED_USER_EMAIL`), rotas `/api/v1/me` e `/api/v1/me/preferences`, e testes unitários + integração Postgres.
3. **Rotas Iniciais (`AGT-FE-001`):** rotas `/entrar`, `/configuracoes` e placeholder navegável das rotas canônicas (`UX-IA-001`) com os 6 estados transversais (`UX-SCR-000`) e verificação visual contra `07-wrapped-notifications-settings-login.html`.
4. **Auditoria Piloto (`AGT-QA-001`):** suíte Playwright inicial (`390×844` e `1920×1080`), verificação `axe-core`, confirmação dos 4 portões do CI e validação de deploy custo zero em Cloudflare Workers + Neon Postgres São Paulo.

---

## 3. Verificação Formal do *Readiness Gate* (`GOV-GATE-001`)

Todos os seis critérios obrigatórios de prontidão definidos em [`GOV-001`](./engineering-foundation.md) foram verificados em `main`:

| # | Critério (`GOV-GATE-001`) | Estado | Evidências Verificadas em `main` |
| :---: | :--- | :---: | :--- |
| **1** | **Fonte da verdade operacional** | `PASSED` | [`IDX-001`](../INDEX.md), [`GOV-001`](./engineering-foundation.md), [`ADR-001`](../decisions/ADR-001-knowledge-and-github-governance.md), CI `docs-governance.yml` e `validate-docs.py --strict-approved`. |
| **2** | **Escopo do 1.0 fechado e não ambíguo** | `PASSED` | [`PRD-001`](../product/01-vision-and-scope.md), [`PRD-002`](../product/02-domain-and-business-rules.md) (`BR-001`–`013`), [`PRD-003`](../product/03-functional-requirements.md) (`REQ-001`–`016`), [`PRD-004`](../product/04-non-functional-and-migration.md) (`NFR-*`). |
| **3** | **UX, Identidade Visual e Design System especificados** | `PASSED` | [`DS-001`](../design/01-visual-identity-and-tokens.md), [`UX-001`](../design/02-information-architecture-and-flows.md), [`UX-002`](../design/03-screens-and-interaction-specs.md), [`DS-002`](../design/04-component-catalog-and-states.md) e 7 protótipos aprovados em `docs/design/prototypes/`. |
| **4** | **Fronteiras e dados decididos** | `PASSED` | [`ADR-003`](../decisions/ADR-003-fullstack-pwa-stack.md)–[`ADR-006`](../decisions/ADR-006-web-push-and-cron.md), [`ARC-001`](../architecture/01-system-architecture-and-modules.md), [`DB-001`](../architecture/02-data-model-and-performance.md), [`CTR-001`](../architecture/03-contracts-and-interfaces.md) (orçamento US\$ 0/mês). |
| **5** | **Qualidade e contenção de regressão definidas** | `PASSED` | [`GOV-006`](./development-and-quality-process.md) (`GOV-QA-001`, `GOV-CI-001` com 4 portões obrigatórios e Postgres 16 Docker). |
| **6** | **Agentes delimitados e prontos para o piloto** | `PASSED` | Onda 3 definida com `write_scope` disjunto (`AGT-UI-001`, `AGT-BE-001`, `AGT-FE-001`, `AGT-QA-001`) + escopo fechado da Fatia 0 (`GOV-ROAD-002`). |

> **Veredito Oficial:** ***Readiness Gate* APROVADO.** O planejamento pré-implementação (Blocos 1 a 6) está encerrado e a construção incremental do **Canário 1.0** está oficialmente liberada a partir da **Fatia 0 (*Walking Skeleton*)**.
