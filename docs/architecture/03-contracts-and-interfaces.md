---
doc_id: CTR-001
title: Contratos Públicos, Erros Estruturados e Fronteira com o Design System — Canário 1.0
status: approved
normative: true
owner_scope: architecture
depends_on:
  - GOV-005
  - ADR-003
  - ADR-005
  - ARC-001
  - DB-001
  - PRD-002
  - PRD-003
  - PRD-004
  - DS-001
  - UX-001
  - UX-002
  - DS-002
last_updated: 2026-12-30
---

# Contratos Públicos, Erros Estruturados e Fronteira com o Design System (`CTR-001`)

Este documento especifica os contratos públicos tipados de consulta e comando da API (`/api/v1/*`), o protocolo de idempotência e erros estruturados (`UX-SCR-000`), o contrato da fila offline (`ADR-005`) e a fronteira normativa de implementação do Design System (`DS-001`/`DS-002`) na stack escolhida (`ADR-003`).

---

## 1. Protocolo Geral, Idempotência e Erros Estruturados (`CTR-ERR-001`)

1. **Tipagem ponta a ponta:** Todas as rotas são expostas em `/api/v1/*` via **Hono RPC** com validação de entrada/saída em **Zod** (`src/domain/contracts/`). Valores monetários trafegam estritamente em **centavos inteiros (`*_cents`)**, datas de negócio em `YYYY-MM-DD` (`America/Sao_Paulo`) e timestamps em ISO 8601 UTC.
2. **Idempotência obrigatória (`BR-012`):** Toda mutação (`POST`, `PATCH`, `DELETE`) exige o header `Idempotency-Key: <uuid-v4>`. Retentativas com a mesma chave retornam exatamente o status e o corpo persistidos em `idempotency_keys`, sem reexecutar efeitos colaterais.
3. **Concorrência otimista (`ADR-005`):** Toda edição ou exclusão de entidade versionada envia `expectedVersion: number`. Divergência retorna HTTP `409` (`VERSION_CONFLICT`) com o snapshot atual do servidor para resolução explícita pelo usuário.
4. **Envelope canônico de erro (`UX-SCR-000`):** Toda falha retorna JSON previsível confirmando se o estado permaneceu intacto:

```json
{
  "error": {
    "code": "POCKET_INSUFFICIENT_FREE_BALANCE",
    "message": "Saldo livre insuficiente na Caixinha de Contas. Nenhum saldo foi alterado.",
    "stateMutated": false,
    "details": { "freeBalanceCents": 12000, "requestedCents": 25000 }
  }
}
```

### Catálogo Fechado de Códigos Semânticos de Erro

| Código | HTTP | Comportamento Esperado na UI (`UX-SCR-000`) |
| :--- | :---: | :--- |
| `UNAUTHORIZED` | `401` | Redireciona para `/entrar` preservando rota de retorno (não apaga fila offline local). |
| `FORBIDDEN_USER` | `403` | Bloqueio de acesso na tela `/entrar` para conta Google fora da *allowlist*. |
| `VALIDATION_ERROR` | `422` | Exibe erros inline nos campos indicados em `details.fieldErrors`. |
| `VERSION_CONFLICT` | `409` | Abre diálogo explícito: **Manter servidor** vs. **Aplicar minha alteração** (`ADR-005`). |
| `POCKET_INSUFFICIENT_FREE_BALANCE` | `409` | Bloqueio inline com atalho direto para reduzir/desreservar pendências (`BR-004`). |
| `SALE_TOTAL_BELOW_PAID` | `409` | Bloqueio inline orientando estornar amortizações excedentes antes de reduzir venda (`BR-007`). |
| `YIELD_BALANCE_BELOW_CURRENT` | `422` | Bloqueio inline orientando registrar resgate ou ajuste de saldo (`BR-009`). |
| `INTERNAL_ERROR` | `500` | Estado `error` confirmando que nenhum saldo foi alterado + botão `Tentar novamente`. |

---

## 2. Catálogo Canônico de Consultas e Comandos (`CTR-API-001`)

### 2.1 Painel Principal e Retrospectiva *Wrapped* (`MOD-006`)
- **`GET /api/v1/dashboard?month=YYYY-MM&scope=all|personal|business&evolutionMonths=6|12`**
  - *Retorna em 1 payload consolidado (zero escrita em leitura):*
    - **Blocos globais (não alterados por `scope`):**
      - `todayPendingCard`: `{ count, overdueCount, items[] }` (`REQ-016`);
      - `freeToSpend`: `{ freeCents, deficitCents, bottleneckDate?, bottleneckLabel?, operationalTotalCents, upcomingUncoveredCents, curve60d: Array<{ date, balanceCents }> }` (`BR-005`);
      - `walletCards`: cartões ativos ordenados pelo próximo vencimento com fatura atual, fechamento, vencimento, limite disponível (`BR-013`), `visualTheme: CardVisualTheme | null` (override salvo; `null` = automático) e `resolvedVisualTheme: CardVisualTheme` (tema efetivo resolvido no domínio dentre os 10 temas de `DS-TOK-008`).
    - **Blocos filtrados por `scope`:**
      - `monthlySummary`: `{ consolidated: { incomeCents, expenseCents, balanceCents, savingsRateBps }, planned: { incomeCents, expenseCents, balanceCents }, savingsGoalProgress? }`;
      - `categoriesBreakdown`: `{ expenses: CategoryBreakdownItem[], incomes: CategoryBreakdownItem[] }` — cada item traz `categoryId`, `name`, `colorToken`, `consolidatedCents`, `plannedTotalCents`, `shareBps` e, em despesas, `budgetAlert?: { status: 'warning' | 'exceeded', percentBps }` (`UX-SCR-001`);
      - `evolution`: série mensal (`6` ou `12` pontos) de entradas, despesas líquidas e balanço;
      - `radar`: próximas pendências com `coverageStatus` (`unreserved` | `partially_reserved` | `reserved`), `reservedCents` e `uncoveredCents`.
- **`GET /api/v1/wrapped?month=YYYY-MM`**
  - Retorna os 8 blocos canônicos da Retrospectiva *Wrapped* (`REQ-013`) derivados exatamente da mesma agregação SQL do Painel e do Raio-X Comercial.

### 2.2 Extrato Unificado, Lançamentos e Ações em Lote (`MOD-002`)
- **`GET /api/v1/transactions?month=YYYY-MM&scope=&status=&accountId=&categoryId=&q=&cursor=&limit=50`** — paginação por cursor determinístico `(effectiveDate, id)`.
- **`POST /api/v1/transactions`** — cria `income`, `expense`, `refund` (conta ou cartão; à vista ou parcelado com diferença de centavos na 1ª parcela — `BR-008`).
- **`PATCH /api/v1/transactions/:id`** — edita campos com `expectedVersion` e reequilibra reserva vinculada se o valor mudar (`BR-004`).
- **`DELETE /api/v1/transactions/:id?scope=single|all_installments`** — exclusão explícita segura (`AUD-UX-018` eliminado).
- **`POST /api/v1/transactions/:id/settle`** — confirma pagamento/recebimento na data efetiva; se for entrada recorrente com `allocation_rules`, retorna `allocationSuggestions[]` para confirmação opcional (`UX-FLOW-001`).
- **`POST /api/v1/transactions/batch`** — executa quitação ou reserva em lote em transação ACID única (*all-or-nothing*, `DB-TX-001`) com `Idempotency-Key` (`BR-012`, `REQ-009`).
  - **Payload:** `{ action: 'settle' | 'reserve', transactionIds?: UUID[], invoiceIds?: UUID[], accountId?: UUID, billsPocketAccountId?: UUID, paidDate?: YYYY-MM-DD }`, exigindo de `1` a `50` alvos únicos no somatório `transactionIds + invoiceIds` (retrocompatível com chamadas contendo apenas `transactionIds`; `billsPocketAccountId` obrigatório em `action: 'reserve'`).
  - **Regras contratuais:** Em `reserve`, soma o `uncoveredCents` de todas as despesas e faturas em aberto antes de gravar (`409 POCKET_INSUFFICIENT_FREE_BALANCE`, `stateMutated: false`, se faltar saldo livre em `bills_pocket`, `BR-004`), trata alvos já 100% reservados como *no-op* seguro e rejeita alvos inexistentes ou faturas quitadas/zeradas (`422 VALIDATION_ERROR`, `stateMutated: false`). Em `settle`, quita despesas e faturas (usando `accountId` ou conta operacional padrão de `BR-008` quando omitido, nunca `emergency_reserve`/`goal_pocket`) e consome ou libera reservas conforme `BR-004`.
  - **Resposta (`200`, retrocompatível):** `{ action, processedCount, transactions: TransactionDto[], invoices: BatchInvoiceResultDto[] }`, onde `processedCount = transactions.length + invoices.length` e cada item de `invoices` retorna `{ id, status, remainingCents, reservedCents, uncoveredCents, coverageStatus, version }`.

### 2.3 Carteira, Caixinhas, Reservas e Cartões (`MOD-003`, `MOD-004`)
- **`GET /api/v1/wallet?evolutionMonths=6|12`** — Patrimônio consolidado decomposto por papel, série histórica, contas operacionais, caixinhas (com saldo livre/reservado, CDI vigente, média de aportes e `accounts[].cdiProjection` calculado exclusivamente para `goal_pocket` e `emergency_reserve` com `% CDI` configurado — `null` para `operational` e `bills_pocket`), cobertura da Reserva de Emergência e bloco aditivo retrocompatível **`yields`** (`REQ-015`, `BR-003`, `BR-009`, `BR-013`; consulta 100% somente-leitura com zero escrita em `GET`, aproveitando `idx_tx_paid_month` SARGable dentro de `NFR-PERF-001`):
  - **`yields`:** `{ referenceMonth: YYYY-MM, referenceYear: number, realized: { monthCents, yearCents, byAccount: Array<{ accountId, accountName, accountRole, isArchived, monthCents, yearCents }> }, projected: { nextMonthCents, next12MonthsCents, eligibleAccountsCount, eligibleBalanceCents, byAccount: Array<{ accountId, accountName, accountRole, currentBalanceCents, cdiPercentBps, irRateBps, netAnnualRateBps, projectedNextMonthYieldCents, projected12MonthsYieldCents }> } }` (`referenceMonth`/`referenceYear` em `America/Sao_Paulo`; `realized` inclui `bills_pocket` e contas arquivadas com `kind = 'yield'` no período; `projected` — `nextMonthCents`, `next12MonthsCents`, `eligibleAccountsCount`, `eligibleBalanceCents` e `byAccount` — agrega exatamente em centavos exclusivamente `goal_pocket` e `emergency_reserve` ativas com `% CDI` configurado e saldo `> 0`).
- **`POST /api/v1/transfers`** — transferência atômica pareada (`transfer_group_id`).
- **`POST /api/v1/accounts/:id/reconcile`** — fluxo *"Bater Saldo"* retornando diferença, pendências abertas e confirmando `balance_adjustment` atômico (`REQ-005`).
- **`POST /api/v1/accounts/:id/yield`** — disponível para `bills_pocket`, `goal_pocket` e `emergency_reserve` (operação *online-only*, fora de `OutboxMutation`). Payload: `{ mode: 'yield_amount' | 'bank_balance', valueCents, date?, notes?, destination? }` com bloqueio `422 YIELD_BALANCE_BELOW_CURRENT` (`stateMutated: false`) quando `bank_balance < saldo_atual` (`BR-009`).
  - **`destination` (opcional, padrão `{ type: 'keep_in_pocket' }`):**
    - `{ type: 'keep_in_pocket' }` — aceito em `bills_pocket`, `goal_pocket` e `emergency_reserve`;
    - `{ type: 'transfer', destinationAccountId }` — **exclusivo de `bills_pocket`**; rejeita conta destino igual à origem, inexistente ou arquivada (`422 VALIDATION_ERROR`, `stateMutated: false`) e valida saldo livre pós-rendimento (`409 POCKET_INSUFFICIENT_FREE_BALANCE` em estado anômalo);
    - `{ type: 'apply_reservation', transactionId | invoiceId }` (XOR obrigatório) — **exclusivo de `bills_pocket`**; exige alvo pendente/em aberto com `uncoveredCents > 0` (caso contrário `422 VALIDATION_ERROR`, `stateMutated: false`), aplica `min(yieldCents, uncoveredCents)` via upsert em `expense_reservations` e mantém eventual excedente livre na caixinha.
    - Enviar `destination.type` diferente de `keep_in_pocket` para `goal_pocket` ou `emergency_reserve` retorna `422 VALIDATION_ERROR` (`stateMutated: false`).
  - **Resposta (`201`, retrocompatível):** `{ accountId, previousBalanceCents, yieldCents, newBalanceCents, transaction, destinationType, pocketFreeBalanceCents, transfer, reservation }`, onde `transfer` contém `{ transferGroupId, destinationAccountId, outTransaction, inTransaction } | null` e `reservation` contém `{ reservation, appliedCents, unallocatedRemainderCents, targetCoverageStatus, targetReservedTotalCents } | null`.
- **`POST/PATCH/DELETE /api/v1/reservations`** — gestão reversível de reservas em `bills_pocket` para despesas ou faturas (`REQ-006`).
- **`GET /api/v1/cards`**, **`POST /api/v1/cards`**, **`PATCH /api/v1/cards/:id`**, **`GET /api/v1/invoices/:id`**, **`POST /api/v1/invoices/:id/payments`** — suporta `paymentType: 'full' | 'specific_items' | 'generic_partial'` (`BR-008`). Os contratos de leitura de cartão (`GET /api/v1/cards`, respostas de `POST`/`PATCH /api/v1/cards` e o bloco `card` em `GET /api/v1/invoices/:id`) expõem `visualTheme: CardVisualTheme | null` (override salvo; `null` = automático) e `resolvedVisualTheme: CardVisualTheme` (tema efetivo resolvido no domínio dentre `'obsidian' | 'purple' | 'orange' | 'red' | 'blue' | 'navy' | 'green' | 'teal' | 'gold' | 'graphite'`). Os payloads *online-only* de `POST /api/v1/cards` e `PATCH /api/v1/cards/:id` aceitam `visualTheme?: CardVisualTheme | null` (permitindo `PATCH` alterando exclusivamente `visualTheme`, inclusive resetando para `null` = automático).

### 2.4 Planejamento, Comercial e Notificações (`MOD-005`, `MOD-007`, `MOD-008`)
- **`GET /api/v1/planning?month=YYYY-MM`** + CRUD de `/categories`, `/recurrences` (materializando ≥ 60 dias e limpando futuros pendentes ao pausar/excluir — `BR-011`), `/budgets` e `POST /api/v1/recurrences/:id/apply-allocations`.
- **`GET /api/v1/commercial/overview?month=YYYY-MM`** (Faturamento, Despesas, Lucro, Participação %, Ticket Médio, Fiados a receber/vencidos, Top Clientes e Produtos/Serviços por regime de caixa — `BR-006`) + CRUD de `/commercial/sales`, `POST/DELETE /commercial/sales/:id/amortizations`, `/commercial/clients` e `/commercial/catalog`.
- **`GET /api/v1/me`**, **`PATCH /api/v1/me/preferences`**, **`GET /api/v1/notifications`**, **`PATCH /api/v1/notifications/:id/read`**, **`PUT /api/v1/notifications/preferences`**, **`POST/DELETE /api/v1/push/subscriptions`**.

---

## 3. Contrato da Fila Offline (`CTR-OFF-001`)

Armazenada no banco IndexedDB `canario_outbox` (store `outbox_mutations`) e drenada em FIFO por `MOD-009` (`ADR-005`):

```ts
type OutboxMutation = {
  clientMutationId: string; // UUID v4 -> enviado como header Idempotency-Key
  operation:
    | 'transaction.create' | 'transaction.update' | 'transaction.delete' | 'transaction.settle' | 'transaction.batch'
    | 'transfer.create' | 'reservation.upsert' | 'reservation.delete'
    | 'sale.create' | 'sale.update' | 'sale.delete' | 'sale.amortize';
  method: 'POST' | 'PATCH' | 'DELETE';
  path: string;
  payload: unknown;
  expectedVersion?: number;
  status: 'queued' | 'syncing' | 'conflict' | 'failed';
  retryCount: number;
  lastError?: { code: string; message: string };
  createdAt: string;
};
```

> Operações administrativas/estruturais (configurações OAuth, arquivar contas/cartões, alterar ciclo de cartão, exportar PDF) permanecem *online-only* com aviso explícito quando offline (`ADR-005`).

---

## 4. Fronteira de Implementação com o Design System (`CTR-DS-001`)

Para garantir fidelidade absoluta a [`DS-001`](../design/01-visual-identity-and-tokens.md), [`UX-001`](../design/02-information-architecture-and-flows.md), [`UX-002`](../design/03-screens-and-interaction-specs.md) e [`DS-002`](../design/04-component-catalog-and-states.md) no Bloco 5+:

1. **Fonte única de tokens no Tailwind CSS v4:** `src/web/styles/tokens.css` declara 100% dos tokens semânticos de `DS-001` (`surface.*`, `text.*`, `border.*`, `highlight.*`, `accent.*`, `semantic.*`, `--card-theme-*` de `DS-TOK-008`, `type.*` com `tabular-nums`, raios e `env(safe-area-inset-bottom)`) via `@theme` e variáveis/seletores dedicados. É proibido usar cores hexadecimais literais ou escalas paralelas fora de `tokens.css` (`DS-GOV-001`).
2. **Primitivos acessíveis em `src/web/components/ui/`:** Construídos sobre **Radix UI** (`Dialog`/`Sheet`, `Popover`, `Select`, `Tabs`, `Checkbox`, `Switch`) com `role="dialog"`, `aria-modal="true"`, associação obrigatória `htmlFor`/`id`, foco visível (`focus-visible`) e `Escape` não destrutivo (`DS-A11Y-001`).
3. **Componentes canônicos únicos (Mobile = Desktop):** `MoneyInput` (separador decimal fixo em centavos inteiros), `TransactionSheet`, `SaleSheet`, `AllocationSuggestionSheet`, `CardWalletStack` e `OfflineStatusBanner` possuem **uma única implementação responsiva**, eliminando definitivamente árvores duplicadas (`AUD-SYN-002`).
