---
doc_id: CR-009
title: Visibilidade de valores já reservados e faltantes em faturas e pendências parcialmente reservadas
status: verified
normative: false
owner_scope: change-management
change_level: 1
depends_on:
  - GOV-006
  - DS-001
  - DS-002
  - UX-002
  - CTR-001
last_updated: 2026-12-29
---

# Solicitação de Mudança `CR-009` — Visibilidade de valores já reservados e faltantes em faturas e pendências parcialmente reservadas

## 1. Problema Observado e Evidências
- **Ambiente / Superfície:** Mobile iOS PWA (`390×844`) e Desktop (`1920×1080`) nas telas `/painel` (Radar de Vencimentos, Card de Pendências e *Wallet* de Cartões), `/carteira/cartoes` (*Wallet* de Cartões e Resumo da Fatura), `/extrato` (lista de lançamentos pendentes) e `/carteira` (bloco *Pendências reservadas* da Caixinha de Contas).
- **Sintoma observado:** Quando uma fatura de cartão ou despesa pendente possui reserva parcial na *Caixinha de Contas* (`coverageStatus === 'partially_reserved'`), a interface informa apenas o percentual (ex.: badge `27% reservada` no Radar de Vencimentos e no Extrato) ou o texto genérico `Reserva parcial` (na *Wallet* de Cartões), ou ainda apenas o valor já reservado sem o saldo faltante (no Resumo da Fatura em `/carteira/cartoes`). O usuário não consegue ver diretamente **quanto já está reservado (`R$`)** e **quanto falta reservar (`R$`)** sem abrir a folha de edição/reserva ou fazer cálculo mental.
- **Comportamento esperado:** Em toda superfície que sinaliza reserva parcial de fatura ou pendência, o usuário visualiza de imediato e sem ambiguidade (`DS-PRIN-001`, princípio *Clareza* e *Consistência*) o valor **já reservado (`R$`)** e o valor que **falta reservar (`R$`)**, em `tabular-nums lining-nums`, fonte `≥ 12px` e **sem truncamento de dígitos monetários** (`DS-TOK-006`, `DS-A11Y-001`).

---

## 2. Causa-Raiz Comprovada no Código

### 2.1 Verificação de API e Contratos (`CTR-001`) — Sem necessidade de alteração no backend
A inspeção do backend e dos contratos Zod comprova que **todos os payloads já retornam os dados necessários em centavos inteiros**:
1. **`GET /api/v1/dashboard`** ([`src/domain/contracts/dashboard.ts`](../../src/domain/contracts/dashboard.ts) e [`src/server/modules/dashboard/service.ts`](../../src/server/modules/dashboard/service.ts)):
   - `radar[]` (`radarItemSchema`, linhas 158–176; montado em `dashboard/service.ts` linhas 501–516 e 586–604): já retorna `amountCents`, `reservedCents`, `uncoveredCents` (`Math.max(0, amountCents - reservedCents)`) e `coverageStatus`.
   - `todayPendingCard.items[]` (`todayPendingItemSchema`, linhas 35–54; montado em `dashboard/service.ts` linhas 471–489 e 563–582): já retorna `amountCents`, `reservedCents`, `uncoveredCents` e `coverageStatus`.
   - `walletCards[]` (`walletCardSummarySchema`, linhas 83–98; montado em `dashboard/service.ts` linhas 624–650): já retorna `currentInvoiceCents`, `reservedCents`, `uncoveredCents` (`Math.max(0, currentInvoiceCents - reservedCents)`) e `coverageStatus`.
2. **`GET /api/v1/cards` e `GET /api/v1/invoices/:id`** ([`src/domain/contracts/cards.ts`](../../src/domain/contracts/cards.ts) e [`src/server/modules/cards/service.ts`](../../src/server/modules/cards/service.ts)):
   - `invoiceSummarySchema` (linhas 82–98; montado em `cards/service.ts` linhas 217–241 via `calculateInvoiceFinancials` em `src/domain/cards.ts` linhas 225–247): já retorna `remainingCents`, `reservedCents`, `uncoveredCents` e `coverageStatus`.
3. **`GET /api/v1/transactions`** ([`src/domain/contracts/transactions.ts`](../../src/domain/contracts/transactions.ts), `transactionDtoSchema` linhas 238–267):
   - Retorna `amountCents`, `reservedAmountCents` e `coverageStatus`. O valor faltante é derivado de forma exata em centavos inteiros no cliente (`Math.max(0, tx.amountCents - tx.reservedAmountCents)`), sem alteração de contrato.

### 2.2 Lacunas de exibição comprovadas no Frontend (`src/web/features/**`)
1. **Radar de Vencimentos (`/painel`)** — [`src/web/features/dashboard/dashboard-page.tsx`](../../src/web/features/dashboard/dashboard-page.tsx) (linhas 123–135 e 1049–1064):
   - `getRadarCoverageBadge` exibe apenas `<Badge variant="warning">{pct}% reservada</Badge>`.
   - Os metadados do `ListRow` (linhas 1055–1063) mostram somente data relativa e conta/fatura; `item.reservedCents` e `item.uncoveredCents` são ignorados na renderização.
2. **Card Retrátil de Pendências (`/painel`)** — [`src/web/features/dashboard/today-pending-card.tsx`](../../src/web/features/dashboard/today-pending-card.tsx) (linhas 241–273):
   - `exceptionBadge` trata apenas `item.isOverdue` e `item.coverageStatus === 'reserved'`, omitindo `partially_reserved` (nem badge nem valores `reservedCents` / `uncoveredCents`).
3. ***Wallet* de Cartões (compartilhada em `/painel` e `/carteira/cartoes`)** — [`src/web/features/cards/card-wallet-stack.tsx`](../../src/web/features/cards/card-wallet-stack.tsx) (linhas 7–19 e 148–191):
   - `CardWalletStackItem` recebe `reservedCents?: number` e `coverageStatus?: CoverageStatus`, mas não declara `uncoveredCents?: number` (nem repassa esse campo em `dashboard-page.tsx` linhas 253–270 e `cards-page.tsx` linhas 217–233).
   - No cartão ativo (linhas 153–157), `partially_reserved` renderiza apenas `<Badge variant="warning">Reserva parcial</Badge>`, sem percentual e sem os valores em `R$` (reservado e faltante).
4. **Resumo da Fatura (`/carteira/cartoes`)** — [`src/web/features/cards/cards-page.tsx`](../../src/web/features/cards/cards-page.tsx) (linhas 441–484):
   - O badge (linhas 448–452) exibe `{reservePct}% reservada · {formatCentsToBRL(invoiceSummary.reservedCents)}`, mostrando apenas o valor já reservado; `invoiceSummary.uncoveredCents` não é exibido nem no badge nem nos KPIs (linhas 461–484).
5. **Extrato Unificado (`/extrato`)** — [`src/web/features/extract/extract-page.tsx`](../../src/web/features/extract/extract-page.tsx) (linhas 152–159 e 888–908):
   - `getRowVisualState` renderiza `<Badge variant="info">{pct}% reservada</Badge>` (inclusive usando variante `info` em vez de `warning`, divergindo de `DS-COMP-004` linha 69 e do Radar de Vencimentos) e a linha (`ListRow`, linhas 888–907) não exibe quanto já está reservado nem quanto falta reservar.
6. **Caixinha de Contas — Pendências Reservadas (`/carteira`)** — [`src/web/features/wallet/wallet-page.tsx`](../../src/web/features/wallet/wallet-page.tsx) (linhas 537–562):
   - Exibe `{formatCentsToBRL(bill.reservedAmountCents)} de {formatCentsToBRL(bill.amountCents)}`, sem explicitar `Falta R$ Y` quando `pct < 100`.

---

## 3. Análise de Impacto e Riscos
- **Nível da mudança (`GOV-SCM-001`):** **Nível 1 (Tático / Melhoria de UI)** — não altera regras de negócio (`BR-*`), schema de banco (`DB-001`), contratos de API (`CTR-001`) nem tokens/primitivos do Design System (`DS-001`, `DS-002`).
- **Papéis da Onda 3 envolvidos:**
  - `AGT-FE-001` (`frontend-pwa-engineer`): implementação em `src/web/features/**` e testes de componente;
  - `AGT-QA-001` (`qa-and-ui-auditor`): validação de regressão E2E (iPhone `390×844` e Desktop `1920×1080`), verificação visual de ausência de truncamento (`DS-TOK-006`) e auditoria `axe-core` WCAG 2.1 AA.
- **Módulos / Telas / Specs afetados:**
  - Telas: `/painel` (`dashboard-page.tsx`, `today-pending-card.tsx`), `/carteira/cartoes` (`cards-page.tsx`), componente compartilhado `CardWalletStack` (`card-wallet-stack.tsx`), `/extrato` (`extract-page.tsx`) e `/carteira` (`wallet-page.tsx`, bloco *Pendências reservadas*).
  - Mobile (`390×844`) e Desktop (`1920×1080`): atenção especial à quebra de linha limpa em `ListRow` e `CardWalletStack` para não comprimir ou truncar valores monetários (`DS-TOK-006`) nem gerar overflow horizontal (`overflow-x`).
  - Offline PWA: impacto zero no protocolo de sincronização (`MOD-009`), pois consome os mesmos snapshots já cacheados em TanStack Query / IndexedDB.
  - Acessibilidade (`DS-A11Y-001`): contraste `≥ 4.5:1` nos textos de reservado/faltante (`text-text-secondary`, `text-text-primary`, `text-semantic-warning`) e fonte `≥ 12px` (`text-xs`).
- **Riscos de regressão:**
  - Overflow horizontal ou quebra visual estranha em `390px` quando descrição + valor total + valores de reserva forem longos (ex.: `R$ 12.345,67`).
  - Divergência de arredondamento percentual (`reservePct`) entre telas (ex.: exibir `100% reservada` quando ainda falta `R$ 0,01`, ou `0% reservada` quando já há `R$ 0,01` reservado).
  - Alteração indevida de layout para itens `unreserved` (descobertos) ou `reserved` (100% reservados), que devem permanecer limpos e sem ruído visual.
  - Quebra de seletores/asserções em testes existentes de `dashboard-page.test.tsx`, `cards-page.test.tsx`, `extract-and-transaction-sheet.test.tsx` ou E2E caso algum teste busque exatamente o texto antigo `Reserva parcial`.

---

## 4. Proposta de Solução

### 4.1 Helper puro compartilhado de cobertura parcial
Criar uma função auxiliar pura (ex.: em `src/web/lib/format.ts` ou utilitário de apresentação em `src/web/features/`) para derivar com 100% de consistência entre todas as telas:
- `reservedCents`: `Math.min(Math.max(0, reserved), Math.max(0, total))`
- `uncoveredCents`: `uncovered ?? Math.max(0, total - reservedCents)`
- `percent`: limitado entre `1` e `99` quando `coverageStatus === 'partially_reserved'` (`Math.min(99, Math.max(1, Math.round((reservedCents / Math.max(1, total)) * 100)))`), evitando exibir `0%` ou `100%` para reservas parciais.

### 4.2 Ajustes por superfície (sem novos tokens ou primitivos — 100% `DS-001` / `DS-002`)
**Regra transversal de posicionamento:** em 100% das superfícies abaixo, o badge `{pct}% reservada` (`variant="warning"`, e `Reservada` em `info`) fica **sempre em frente ao nome** do item/cartão (`flex-wrap items-center gap-1.5`), mantendo padrão visual único no app.

1. **Radar de Vencimentos (`dashboard-page.tsx`) e Card de Pendências (`today-pending-card.tsx`) — todas as pendências (faturas e despesas comuns):**
   - Manter o badge `{pct}% reservada` (`variant="warning"`) **sempre na frente do nome** para **qualquer item** (fatura ou despesa) com `coverageStatus === 'partially_reserved'` (incluindo no `TodayPendingCard`).
   - No Radar de Vencimentos, remover o *squircle* lateral de `36px` exclusivo da fatura (movendo o ícone de cartão discreto `13–14px` para o metadado junto ao nome do cartão) e estruturar a linha em **faixa superior exclusiva para `[Nome + Badge]` (largura 100%, sem competir com o valor)** + **segunda faixa com `[Data · Conta]` à esquerda e `[Valor R$ X]` à direita**. Isso garante que o badge `{pct}% reservada` permaneça na frente do nome em `390px` mesmo em cenários de stress (`R$ 12.345,67`).
   - Renderizar a linha secundária de cobertura parcial com `flex-wrap items-center gap-x-3 gap-y-0.5 mt-1` (sem separador `·` solto em caso de quebra de linha):
     - `Reservado` + `<span className="money-value font-semibold text-text-primary">{formatCentsToBRL(reservedCents)}</span>`
     - `Falta` + `<span className="money-value font-semibold text-semantic-warning">{formatCentsToBRL(uncoveredCents)}</span>`
   - Sem `truncate` / `ellipsis`; em `390px`, preserva 100% dos dígitos legíveis (`DS-TOK-006`).
2. ***Wallet* de Cartões (`card-wallet-stack.tsx`, `dashboard-page.tsx`, `cards-page.tsx`):**
   - Adicionar `uncoveredCents?: number` em `CardWalletStackItem` e repassar `card.uncoveredCents` (em `dashboard-page.tsx`) e `card.currentInvoice.uncoveredCents` (em `cards-page.tsx`), com fallback seguro `Math.max(0, currentInvoiceCents - reservedCents)`.
   - No cartão ativo quando `coverageStatus === 'partially_reserved'`:
     - Trocar o badge estático `Reserva parcial` por `{pct}% reservada` (`variant="warning"`) posicionado **em frente ao nome do cartão** (mantendo o status da fatura `Aberta/Fechada/Parcial` na faixa inferior);
     - Renderizar uma linha/grade limpa (`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs tabular-nums`) acima de `Limite disponível` exibindo:
       - `Reservado` + `<strong className="money-value font-semibold text-text-primary">{formatCentsToBRL(reservedCents)}</strong>`
       - `Falta reservar` + `<strong className="money-value font-semibold text-semantic-warning">{formatCentsToBRL(uncoveredCents)}</strong>`
3. **Resumo da Fatura (`/carteira/cartoes` — `cards-page.tsx`):**
   - Ajustar a grade de KPIs da fatura (`Restante a pagar`, `Total da fatura`, `Já pago`) para layout `1 + 2` em mobile (`Restante a pagar` em `col-span-2` e `Total da fatura` | `Já pago` em 2 colunas abaixo; expandindo para `lg:grid-cols-3` em Desktop), evitando sobreposição horizontal em valores altos (`R$ 12.345,67`, `DS-TOK-006`).
   - Quando `invoiceSummary.coverageStatus === 'partially_reserved'`:
     - Posicionar o badge conciso `{reservePct}% reservada` (`variant="warning"`) **em frente ao nome do cartão** (mesmo padrão da *Wallet* e do Radar);
     - Exibir, logo abaixo da grade de KPIs da fatura (separado por `border-t border-border-hairline pt-3`), um par de métricas em `grid grid-cols-2 gap-3` (sem sub-card, fiel a `DS-COMP-004`):
       - **Reservado na caixinha:** `formatCentsToBRL(invoiceSummary.reservedCents)` (`money-value font-bold text-text-primary`)
       - **Falta reservar:** `formatCentsToBRL(invoiceSummary.uncoveredCents)` (`money-value font-bold text-semantic-warning`)
4. **Extrato Unificado (`/extrato` — `extract-page.tsx`):**
   - Posicionar o badge `{pct}% reservada` (`variant="warning"`, alinhado a `DS-COMP-004` linha 69) **sempre na frente do nome do lançamento** usando o mesmo padrão de 2 faixas do Radar (`[Nome + Badge]` na faixa superior em largura livre, sem competir com o valor monetário; `[Conta · Categoria]` à esquerda ↔ `[Valor]` à direita na segunda faixa), evitando que o badge quebre para baixo do nome em `390px` mesmo em cenários de stress (`R$ 4.890,50` / `R$ 12.345,67`).
   - Abaixo dos metadados (quando `tx.status === 'pending' && tx.coverageStatus === 'partially_reserved'`), exibir a linha secundária `Reservado R$ X  Falta R$ Y` (`uncoveredCents = Math.max(0, tx.amountCents - tx.reservedAmountCents)`), sem truncamento.
5. **Caixinha de Contas — Pendências Reservadas (`/carteira` — `wallet-page.tsx`):**
   - Padronizar o badge em frente ao nome para `{pct}% reservada` (`warning`) quando `pct < 100` e complementar os metadados com `· Falta {formatCentsToBRL(bill.amountCents - bill.reservedAmountCents)}` em `money-value text-semantic-warning`, mantendo paridade total entre todas as telas do app.

---

## 5. Critérios Objetivos de Aceitação
- [x] **Radar de Vencimentos (`/painel`):** Itens (faturas ou despesas) com `coverageStatus === 'partially_reserved'` exibem o badge `{pct}% reservada` (`warning`) e os valores exatos `Reservado R$ X` e `Falta R$ Y` sem truncamento em `390×844` e `1920×1080`.
- [x] **Card de Pendências (`/painel`):** Pendências de hoje/atrasadas parcialmente reservadas exibem claramente `Reservado R$ X` e `Falta R$ Y` sem truncamento.
- [x] ***Wallet* de Cartões (`/painel` e `/carteira/cartoes`):** Cartão ativo com fatura parcialmente reservada exibe badge `{pct}% reservada` (`warning`) + valores `Reservado R$ X` e `Falta reservar R$ Y` em `tabular-nums`, sem overflow horizontal nem truncamento.
- [x] **Resumo da Fatura (`/carteira/cartoes`):** Fatura parcialmente reservada exibe claramente `Reservado` (`R$ X`) e `Falta reservar` (`R$ Y`) além de `Restante a pagar`, `Total da fatura` e `Já pago`.
- [x] **Extrato (`/extrato`) e Caixinha de Contas (`/carteira`):** Pendências parcialmente reservadas exibem badge `warning` (`{pct}% reservada`) e os valores `Reservado R$ X` e `Falta R$ Y` sem truncamento.
- [x] **Integridade de contrato e precisão contábil:** `reservedCents + uncoveredCents === totalCents` (ou `remainingCents` em faturas) ao centavo, sem alteração em `src/server/**` ou `CTR-001`.
- [x] **Ausência de ruído em outros estados:** Itens `unreserved` (descobertos) e `reserved` (100% reservados) preservam a exibição limpa atual sem exibir `Falta R$ 0,00`.
- [x] **Testes de regressão:** Cobertura unitária/componente cobrindo `DashboardPage` (Radar + Wallet + TodayPendingCard), `CardsPage`, `CardWalletStack` e `ExtractPage` com valores altos (ex.: `R$ 12.345,67`) + verificação E2E em `390×844` e `1920×1080` sem overflow horizontal (`scrollWidth <= clientWidth`) e sem `text-overflow: ellipsis` em valores monetários.
- [x] **4 portões do CI (`GOV-CI-001`):** `validate-docs`, `typecheck` + `lint` + `build`, testes unitários/componentes/integração e E2E Playwright + `axe-core` WCAG 2.1 AA 100% verdes.

---

## 6. Verificação e Fechamento
- **Branch de entrega:** `fix/cr-009-partial-reservation-visibility`
- **Commits de implementação e auditoria:**
  - `658d984` (`AGT-FE-001`): `feat(frontend): exibe valores reservados e faltantes em reservas parciais (CR-009)` — helper puro `getPartialReservationMetrics` em `src/web/lib/format.ts`, ajustes nas 5 superfícies (`dashboard-page.tsx`, `today-pending-card.tsx`, `card-wallet-stack.tsx`, `cards-page.tsx`, `extract-page.tsx`, `wallet-page.tsx`) e 9 testes de componente em `tests/components/features/partial-reservation-visibility.test.tsx`. Zero alterações em `src/server/**`, `src/domain/**`, `drizzle/**` ou `src/web/components/ui/**`.
  - `0a26292` (`AGT-QA-001`): `test(e2e): audita visibilidade de reserva parcial da CR-009 em mobile e desktop` — 8 novos testes E2E em `tests/e2e/cr009-partial-reservation-visibility.spec.ts` (`iphone-390` `390×844` e `desktop-1920` `1920×1080`) + atualização de asserção em `tests/e2e/cards.spec.ts`.
- **Evidências dos 4 portões do CI (`GOV-CI-001`):**
  1. **Documentação (`python3 scripts/validate-docs.py --strict-approved`):** VERDE.
  2. **Qualidade estática e build (`typecheck`, `lint`, `build`):** VERDE (0 erros/warnings).
  3. **Testes unitários, componentes e integração PostgreSQL 16:** VERDE — `test:unit` (19 arquivos, 87 testes), `test:components` (22 arquivos, 111 testes), `test:integration` (10 arquivos, 43 testes em `postgres:16-alpine`).
  4. **E2E Playwright + `axe-core` WCAG 2.1 AA (`npm run test:e2e`):** VERDE — 131 passaram, 1 ignorado (pré-existente), 0 falhas, 0 overflow horizontal, 0 `text-overflow: ellipsis` em valores monetários e 0 violações críticas/sérias de acessibilidade.
- **Parecer final (`AGT-QA-001`):** **Aprovado** (0 defeitos encontrados).
