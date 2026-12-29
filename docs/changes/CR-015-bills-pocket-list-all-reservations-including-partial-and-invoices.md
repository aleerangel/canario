---
doc_id: CR-015
title: Listar todas as reservas ativas na Caixinha de Contas (incluindo parciais e faturas)
status: verified
normative: false
owner_scope: change-management
change_level: 1
depends_on:
  - GOV-006
  - PRD-002
  - PRD-003
  - UX-001
  - DS-002
  - DB-001
  - CTR-001
last_updated: 2026-12-29
---

# Solicitação de Mudança `CR-015` — Listar todas as reservas ativas na Caixinha de Contas (incluindo parciais e faturas)

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** `/carteira` — card da **Caixinha de Contas** (`bills_pocket`), seção **`PENDÊNCIAS RESERVADAS`** (Mobile iOS PWA `390×844` e Desktop `1920×1080`) + API `GET /api/v1/wallet`.
- **Sintoma observado:**
  - O cabeçalho da Caixinha de Contas exibe `Reservado: R$ 1.378,60`, mas a lista **`PENDÊNCIAS RESERVADAS`** logo abaixo exibe apenas `TV` (`R$ 30,00 de R$ 30,00`) e `Gol` (`R$ 1.000,00 de R$ 1.000,00`), totalizando `R$ 1.030,00` e **omitindo `R$ 348,60`** de reservas ativas (como faturas de cartão parcialmente/totalmente reservadas ou despesas pendentes além da 1ª página de transações).
  - Além disso, ao clicar em uma pendência listada em **`PENDÊNCIAS RESERVADAS`** para reduzir ou desreservar, o botão **`Desreservar`** não aparece e confirmar alteração de valor falha porque o `ReservationSheet` recebe `reservationId: null` e `reservationVersion: null`.
- **Comportamento esperado (`PRD-002` `BR-004`, `PRD-003` `REQ-006`, `UX-001` `UX-FLOW-004`, `DS-002` `DS-COMP-004`):**
  - Toda reserva ativa vinculada à `bills_pocket` (seja despesa pendente ou fatura de cartão de crédito, parcial ou 100% reservada) deve aparecer na lista **`PENDÊNCIAS RESERVADAS`**, de modo que **`Σ(valor reservado dos itens listados) === total Reservado`** exibido no cabeçalho da caixinha.
  - Cada item deve exibir valor reservado vs. total, badge semântico (`Reservada` em azul-info ou `{pct}% reservada` em âmbar + `Falta R$ Y` quando parcial, diferenciando visualmente faturas com ícone `CreditCardIcon`) e abrir o `ReservationSheet` com `reservationId` e `reservationVersion` reais para permitir **aumentar, reduzir ou desreservar** (`PATCH`/`DELETE /api/v1/reservations/:id`).

---

## 2. Causa-Raiz Comprovada no Código

### 2.1 Fonte de dados incorreta em `/carteira` (`src/web/features/wallet/wallet-page.tsx`)
1. **Derivação indireta via `GET /api/v1/transactions?status=pending&limit=50`:**
   - Em `src/web/features/wallet/wallet-page.tsx`, linhas `59–62` e `111–116`:
     - A tela consulta apenas `useTransactionsInfiniteQuery({ status: 'pending', limit: 50 })` e deriva `reservedPendingBills` filtrando `pages.flatMap((page) => page.transactions).filter((tx) => tx.reservedAmountCents > 0)`.
   - Isso provoca **três falhas estruturais** que explicam a divergência em relação ao total `billsPocket.reservedTotalCents`:
     1. **Omissão total de faturas de cartão (`expense_reservations.invoice_id`):** faturas não existem como linhas em `GET /api/v1/transactions?status=pending` (suas compras individuais ficam vinculadas a `invoice_id`, enquanto a reserva em `expense_reservations` aponta para `invoice_id` e não para `transaction_id`). Porém, `buildAccountSummaries` (`src/server/modules/wallet/service.ts`, linhas `215–222`) soma **todas** as linhas de `expense_reservations` da caixinha (`SUM(reserved_amount_cents)` agrupado por `bills_pocket_account_id`), incluindo faturas. Logo, qualquer reserva de fatura (parcial ou integral) entra no cabeçalho `Reservado`, mas **nunca aparece** na lista `PENDÊNCIAS RESERVADAS`.
     2. **Corte silencioso por paginação (`limit: 50`):** `wallet-page.tsx` utiliza `useTransactionsInfiniteQuery` com `limit: 50`, mas nunca invoca `fetchNextPage()`. Se o usuário possuir mais de 50 lançamentos pendentes (ex.: recorrências projetadas de 60+ dias e parcelas futuras), despesas reservadas fora das 50 primeiras entradas também ficam ocultas na lista.
     3. **Ausência de escopo por `billsPocketAccountId`:** o filtro sobre `tx.reservedAmountCents > 0` não restringe à `bills_pocket` específica exibida no card.

### 2.2 Perda de `reservationId` e `reservationVersion` ao abrir o `ReservationSheet`
- Em `src/web/features/wallet/wallet-page.tsx`, linhas `195–202` (`scrollToReservations`) e linhas `663–670` (`onClick` da `ListRow`), o `reserveTarget` é montado hardcoded com `reservationId: null` e `reservationVersion: null` (pois `TransactionDto` não carrega o ID/versão da linha em `expense_reservations`).
- Em `src/web/features/transactions/reservation-sheet.tsx`:
  - Linha `80`: `hasExistingReservation = Boolean(target.reservationId && target.reservationVersion)` resulta em `false`.
  - Linhas `272–282`: o botão **`Desreservar`** fica oculto.
  - Linhas `125–129`: zerar manualmente o valor apenas fecha o diálogo sem chamar `DELETE /api/v1/reservations/:id`.
  - Linhas `152–166`: alterar o valor dispara `POST /api/v1/reservations` (criação) em vez de `PATCH /api/v1/reservations/:id`, sendo rejeitado pelo backend (`src/server/modules/wallet/service.ts:1566–1578` / `1677–1689`) com `422 VALIDATION_ERROR` (*"Já existe uma reserva desta caixinha..."*).

### 2.3 Lacuna de leitura no backend (`src/server/modules/wallet/service.ts`)
- `getWalletOverview` (`src/server/modules/wallet/service.ts`, linhas `342–499`) retorna `{ patrimony, cdi, emergencyReserve, accounts }`, expondo `reservedTotalCents` agregado por conta, mas não retorna a lista detalhada de reservas ativas (`expense_reservations`) com metadados do alvo (`transaction` ou `invoice`) e `id`/`version` da reserva.

---

## 3. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 1** (correção de bug tático) — não altera regras contábeis (`BR-*`), não cria rotas fora de `CTR-001` (enriquece `GET /api/v1/wallet` de forma puramente aditiva e retrocompatível com o array `reservations[]`) e não altera schema SQL (`DB-001`).
- **Papéis da Onda 3 envolvidos:**
  - `AGT-BE-001`: adicionar leitura somente-leitura das reservas ativas em `getWalletOverview` (`src/server/modules/wallet/service.ts`, `src/domain/contracts/wallet.ts`, `tests/integration/`);
  - `AGT-FE-001`: consumir `walletQuery.data.reservations` em `src/web/features/wallet/wallet-page.tsx` (incluindo faturas, badge parcial, ícone `CreditCardIcon` em faturas e passagem real de `reservationId`/`reservationVersion`/`invoiceId`/`transactionId` para `ReservationSheet`) + testes em `tests/components/features/`;
  - `AGT-QA-001`: validar em `tests/e2e/` (`390×844` e `1920×1080`) e `axe-core` WCAG 2.1 AA.
- **Módulos / Telas / Specs afetados:**
  - `MOD-003` (`src/domain/contracts/wallet.ts`, `src/server/modules/wallet/service.ts`);
  - `/carteira` (`src/web/features/wallet/wallet-page.tsx`);
  - `ReservationSheet` (`src/web/features/transactions/reservation-sheet.tsx`) — já suporta nativamente `invoiceId`, `transactionId`, `reservationId`, `reservationVersion`, `PATCH` e `DELETE`!
  - **Desempenho e zero escrita em `GET` (`ARC-PERF-001`, `DB-IDX-001`):** consulta única SARGable usando `idx_res_pocket` (`expense_reservations(user_id, bills_pocket_account_id)`), mantendo `0` escritas em `GET /api/v1/wallet`.
- **Riscos de regressão:**
  - **Mocks existentes em testes de componente/E2E:** fixtures que mockam `GET /api/v1/wallet` sem o campo `reservations` poderiam quebrar se o frontend assumisse `data.reservations` sem fallback. Mitigação: manter fallback defensivo apenas quando `data?.reservations === undefined` (em produção sempre virá um array, inclusive `[]`) e atualizar os mocks dos testes de `wallet-page` / `partial-reservation-visibility` / `slice1-mock`.
  - **Fatura parcialmente paga + parcialmente reservada:** o `targetAmountCents` de uma reserva de fatura deve ser o **`remainingCents`** (saldo em aberto líquido após estornos e pagamentos parciais), nunca o total bruto, para que `percent` (`{pct}% reservada`) e `Falta R$ Y` batam exatamente com `/painel` e `/carteira/cartoes`.
  - **Invariante `Σ(itens) === Reservado`:** se houver múltiplas caixinhas ou reservas sobre o mesmo alvo, cada item na lista da caixinha deve exibir `reservedAmountCents` (daquela reserva/caixinha) e o filtro deve ser `r.billsPocketAccountId === billsPocket.id`, garantindo `Σ(item.reservedAmountCents) === billsPocket.reservedTotalCents`.

---

## 4. Proposta de Solução

### 4.1 Contrato e Backend (`AGT-BE-001`)
1. **`src/domain/contracts/wallet.ts`:**
   - Definir `walletReservationItemSchema` / `WalletReservationItemDto`:
     - `id: UUID` (ID da `expense_reservations`)
     - `billsPocketAccountId: UUID`
     - `targetType: 'transaction' | 'invoice'`
     - `transactionId: UUID | null`
     - `invoiceId: UUID | null`
     - `description: string` (para despesa: `tx.description`; para fatura: `Fatura ${card.name} (${invoice.billingMonth})`)
     - `dueDate: YYYY-MM-DD`
     - `targetAmountCents: number` (para despesa: `tx.amountCents`; para fatura: `remainingCents` em aberto)
     - `reservedAmountCents: number` (valor reservado nesta caixinha)
     - `totalReservedCents: number` (total reservado no alvo somando todas as caixinhas, para cálculo preciso de cobertura)
     - `uncoveredCents: number` (`Math.max(0, targetAmountCents - totalReservedCents)`)
     - `coverageStatus: 'unreserved' | 'partially_reserved' | 'reserved'`
     - `version: number` (versão da `expense_reservations` para lock otimista no `PATCH`/`DELETE`)
2. **`src/server/modules/wallet/service.ts` (`getWalletOverview`):**
   - Adicionar consulta somente-leitura paralela dentro do `Promise.all` de `getWalletOverview` buscando **todas** as linhas de `expense_reservations` do `userId` (sem `LIMIT 50`), fazendo `LEFT JOIN` com `transactions` (quando `transaction_id IS NOT NULL`) e `credit_card_invoices` + `credit_cards` + agregados de itens/pagamentos (quando `invoice_id IS NOT NULL`, usando a mesma fórmula canônica `GREATEST(0, GREATEST(0, net_cents) - paid_cents)` de `dashboard/service.ts:259–316`), ordenadas por `due_date ASC, er.id ASC`.
   - Retornar `reservations: WalletReservationItemDto[]` no payload de `WalletOverviewResponse` (aditivo, retrocompatível, zero escrita).

### 4.2 Frontend (`AGT-FE-001`)
1. **`src/web/features/wallet/wallet-page.tsx`:**
   - Substituir a derivação de `reservedPendingBills` baseada em `pendingTxQuery` por `walletReservations` derivado de `data?.reservations` filtrado por `r.billsPocketAccountId === billsPocket.id` (mantendo fallback defensivo apenas se `data?.reservations === undefined`).
   - Renderizar cada item na seção **`PENDÊNCIAS RESERVADAS`** exibindo:
     - Título com `CreditCardIcon` discreto quando `item.targetType === 'invoice'` + `item.description`;
     - Badge semântico: `Reservada` (`variant="info"`) quando `coverageStatus === 'reserved'`, ou `{pct}% reservada` (`variant="warning"`) quando `partially_reserved`;
     - Metadados: data formatada (`formatIsoDateShort(item.dueDate)`) + `{formatCentsToBRL(item.reservedAmountCents)} de {formatCentsToBRL(item.targetAmountCents)}` + quando parcial, `Falta {formatCentsToBRL(item.uncoveredCents)}` em `text-semantic-warning`.
   - No `onClick` de cada linha (e em `scrollToReservations`), preencher `ReservationTarget` com:
     - `transactionId: item.transactionId ?? undefined`
     - `invoiceId: item.invoiceId ?? undefined`
     - `description: item.description`
     - `amountCents: item.targetAmountCents`
     - `currentReservedCents: item.reservedAmountCents`
     - `reservationId: item.id`
     - `reservationVersion: item.version`
   - Isso restaura imediatamente o fluxo completo do `ReservationSheet` (`Ajustar reserva`, botão **`Desreservar`** via `DELETE /api/v1/reservations/:id`, e alteração de valor via `PATCH /api/v1/reservations/:id`) tanto para despesas quanto para faturas de cartão.

---

## 5. Critérios Objetivos de Aceitação

- [x] **Integração Postgres (`tests/integration/`):**
  - `GET /api/v1/wallet` executa com **zero escritas** e retorna em `reservations[]` todas as reservas ativas da `bills_pocket`: despesa 100% reservada, despesa parcialmente reservada, fatura de cartão 100% reservada e fatura parcialmente reservada (incluindo fatura parcialmente paga com `targetAmountCents = remainingCents`), com `id`, `version`, `targetType`, `transactionId`/`invoiceId`, `reservedAmountCents`, `uncoveredCents` e `coverageStatus`.
  - Invariante matemática verificada em teste: **`Σ(r.reservedAmountCents para r em reservations da bills_pocket) === billsPocket.reservedTotalCents`** (inclusive com > 50 transações pendentes no banco).
- [x] **Componentes (`/carteira` — `tests/components/features/`):**
  - A seção `PENDÊNCIAS RESERVADAS` exibe despesas e faturas (parciais e totais) cuja soma bate exatamente com o valor `Reservado` do cabeçalho da Caixinha de Contas.
  - Itens parcialmente reservados (despesa ou fatura) exibem `{pct}% reservada` (badge `warning`), `R$ X de R$ Y` e `Falta R$ Z`; itens 100% reservados exibem `Reservada` (badge `info`) sem texto `Falta`.
  - Clicar em uma despesa ou fatura reservada abre `ReservationSheet` no modo **`Ajustar reserva`** com botão **`Desreservar`** visível, disparando `PATCH /api/v1/reservations/:id` ao reduzir valor e `DELETE /api/v1/reservations/:id` ao desreservar.
- [x] **E2E e A11y (`tests/e2e/`):**
  - Fluxo validado em `390×844` (Mobile) e `1920×1080` (Desktop) verificando paridade entre `Reservado` e a soma das pendências/faturas listadas, além de redução e desreserva direta a partir da lista sem erros `axe-core` WCAG 2.1 AA.
- [x] **4 portões do CI (`GOV-CI-001`) verdes.**

---

## 6. Verificação e Fechamento

- **Data de fechamento:** `2026-12-29`
- **Branch:** `fix/cr-015-bills-pocket-list-all-reservations`
- **Parecer do `AGT-QA-001`:** **Aprovado** (0 defeitos bloqueantes, 0 ressalvas)
- **Commits da entrega:**
  - `e52f6c9` — `docs(cr-015): registrar CR-015 aprovado para listagem completa de reservas na Caixinha de Contas`
  - `e07236d` — `fix(wallet): retornar todas as reservas ativas (despesas e faturas) em GET /api/v1/wallet (CR-015)` (`AGT-BE-001`)
  - `0e9aea9` — `fix(wallet): listar todas as reservas ativas na Caixinha de Contas e restaurar ajuste/desreserva (CR-015)` (`AGT-FE-001`)
  - `6d8369f` — `test(e2e): validar listagem completa de reservas e ajuste/desreserva na Caixinha de Contas (CR-015)` (`AGT-QA-001`)
- **Evidências dos 4 portões do CI (`GOV-CI-001`):**
  - `python3 scripts/validate-docs.py --strict-approved` — **PASS** (29 docs canônicos / 60 arquivos Markdown)
  - `npm run typecheck` — **PASS** (0 erros)
  - `npm run lint` — **PASS** (0 erros)
  - `npm run test:unit` — **PASS** (19 arquivos, 92/92 testes)
  - `npm run test:components` — **PASS** (24 arquivos, 135/135 testes)
  - `npm run test:integration` (PostgreSQL 16 via Podman) — **PASS** (13 arquivos, 61/61 testes, incluindo 3 cenários de `tests/integration/cr015-wallet-reservations-listing.test.ts` com prova `SET TRANSACTION READ ONLY` e `> 50` transações pendentes)
  - `npm run build` — **PASS** (SSR + Client bundle)
  - `npm run test:e2e` — **PASS** (163 passed, 1 skipped em `iphone-390` `390×844` e `desktop-1920` `1920×1080`, incluindo `tests/e2e/cr015-bills-pocket-list-all-reservations.spec.ts` com 0 violações `axe-core` WCAG 2.1 AA)
