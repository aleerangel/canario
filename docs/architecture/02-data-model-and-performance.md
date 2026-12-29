---
doc_id: DB-001
title: Modelagem Canônica de Dados, Atomicidade e Desempenho — Canário 1.0
status: approved
normative: true
owner_scope: architecture
depends_on:
  - GOV-005
  - ADR-004
  - ADR-005
  - ADR-006
  - ARC-001
  - PRD-002
  - PRD-003
  - PRD-004
last_updated: 2026-12-29
---

# Modelagem Canônica de Dados, Atomicidade e Desempenho (`DB-001`)

Este documento especifica o esquema relacional limpo do Canário 1.0 em **Neon Postgres (`aws-sa-east-1`)**, suas restrições de integridade (`CHECK`/`UNIQUE`), a política de transações ACID e o plano de índices SARGable para sustentar **navegação `p95 ≤ 500 ms`** e **mutações `p95 ≤ 400 ms`** (`NFR-PERF-001`, `NFR-REL-001`), eliminando estruturalmente `AUD-SYN-001` e `AUD-SYN-003`.

---

## 1. Convenções Canônicas de Tipos e Segurança (`DB-CONV-001`)

1. **Precisão monetária (`BR-001`):** 100% das colunas monetárias utilizam `BIGINT` em **centavos inteiros** com sufixo `*_cents` (`CHECK (amount_cents > 0)` em transações/pagamentos). Taxas e percentuais utilizam `INTEGER` em *basis points* (`*_bps`, onde `10000 = 100,00%`). Proibido `REAL`/`DOUBLE PRECISION`.
2. **Datas SARGable em `America/Sao_Paulo` (`BR-001`, `BR-002`):**
   - Datas de negócio (`due_date`, `pessimistic_due_date`, `closing_date`, `sale_date`, `target_date`) usam tipo `DATE`;
   - Lançamentos pagos armazenam simultaneamente `paid_at TIMESTAMPTZ` (instante real) e **`paid_date DATE`** (data efetiva normalizada em `America/Sao_Paulo` pelo servidor), com `CHECK ((status = 'paid') = (paid_at IS NOT NULL AND paid_date IS NOT NULL))`. Todas as queries mensais filtram sobre `paid_date` ou `due_date` sem conversão de fuso no `WHERE`.
3. **Chaves, Versionamento e Idempotência (`BR-012`, `ADR-005`):**
   - Todas as entidades usam `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`;
   - Entidades editáveis possuem `version INTEGER NOT NULL DEFAULT 1` (incrementado em todo `UPDATE` para lock otimista `409 Conflict`);
   - Tabela `idempotency_keys` garante resposta idempotente para qualquer mutação (cliques duplos, lotes e fila offline).
4. **Isolamento de Dados e Saldo Sem Cache Corrompível:**
   - Toda tabela de negócio possui `user_id UUID NOT NULL REFERENCES users(id)`. Como o banco é acessado exclusivamente pelo Worker Hono (sem PostgREST exposto), o repositório impõe `user_id` autenticado em 100% das queries e valida propriedade de FKs dentro da transação — eliminando o overhead de RLS linha a linha com `EXISTS` (`AUD-DB-011`);
   - O saldo atual de cada conta é agregado via SQL (`initial_balance_cents + Σ(in) − Σ(out)`) sobre índice parcial `WHERE status = 'paid'`, eliminando qualquer risco de dessincronização ou corte de 1.000 linhas (`AUD-DB-010`).

---

## 2. Esquema Canônico de Tabelas (`DB-SCH-001`)

> **Regra anti-legado (`AUD-SYN-003`):** `notes` é estritamente observação humana livre. Nenhum conceito de domínio (transferência, ajuste, rendimento, escopo ou pagamento parcial) pode ser codificado em texto livre.

### 2.1 Identidade, Sessão e Idempotência (`MOD-001`)
- **`users`**: `id (PK)`, `email (TEXT UNIQUE NOT NULL)`, `name (TEXT NOT NULL)`, `business_mode_enabled (BOOLEAN NOT NULL DEFAULT false)`, `business_display_name (TEXT)`, `emergency_cost_override_cents (BIGINT)`, `created_at`, `updated_at`.
- **`sessions`**: `id (TEXT PK — SHA-256 do token)`, `user_id (FK users)`, `expires_at (TIMESTAMPTZ NOT NULL)`, `created_at`.
- **`idempotency_keys`**: `user_id (FK users)`, `key (TEXT)`, `operation_type (TEXT NOT NULL)`, `response_status (SMALLINT NOT NULL)`, `response_body (JSONB NOT NULL)`, `created_at (TIMESTAMPTZ NOT NULL)`, `PRIMARY KEY (user_id, key)`. *(Retenção de 30 dias limpa pelo cron).*

### 2.2 Contas, Caixinhas e Reservas (`MOD-003`)
- **`accounts`**: `id (PK)`, `user_id`, `name`, `role (ENUM: 'operational' | 'bills_pocket' | 'goal_pocket' | 'emergency_reserve')`, `initial_balance_cents (BIGINT NOT NULL DEFAULT 0)`, `cdi_percent_bps (INTEGER)`, `target_amount_cents (BIGINT)`, `target_date (DATE)`, `target_months (SMALLINT)`, `archived_at (TIMESTAMPTZ)`, `version`, `created_at`, `updated_at`. *(Sem novas tabelas ou colunas: `cdi_percent_bps` nullable suporta `bills_pocket` opcionalmente — padrão `NULL` — além de `goal_pocket` e `emergency_reserve`, enquanto `target_*` permanece exclusivo de `goal_pocket`/`emergency_reserve`).*
- **`expense_reservations`**: `id (PK)`, `user_id`, `bills_pocket_account_id (FK accounts)`, `transaction_id (FK transactions ON DELETE CASCADE)`, `invoice_id (FK credit_card_invoices ON DELETE CASCADE)`, `reserved_amount_cents (BIGINT CHECK > 0)`, `version`, `created_at`, `updated_at`.
  - *Constraints:* `CHECK ((transaction_id IS NOT NULL) <> (invoice_id IS NOT NULL))`, `UNIQUE (bills_pocket_account_id, transaction_id)`, `UNIQUE (bills_pocket_account_id, invoice_id)`.

### 2.3 Cartões de Crédito e Faturas (`MOD-004`)
- **`credit_cards`**: `id (PK)`, `user_id`, `name`, `limit_cents (BIGINT CHECK >= 0)`, `closing_day (SMALLINT CHECK 1..31)`, `due_day (SMALLINT CHECK 1..31)`, `default_account_id (FK accounts)`, `visual_theme (TEXT NULL)`, `archived_at`, `version`, `created_at`, `updated_at`.
  - *Constraints:* `CHECK (visual_theme IS NULL OR visual_theme IN ('obsidian', 'purple', 'orange', 'red', 'blue', 'navy', 'green', 'teal', 'gold', 'graphite'))`, onde `NULL` representa detecção automática determinística a partir de `name` (fallback `obsidian`) e valor preenchido representa personalização manual do usuário (`DS-TOK-008`).
- **`credit_card_invoices`**: `id (PK)`, `user_id`, `credit_card_id (FK credit_cards)`, `billing_month (CHAR(7) NOT NULL — 'YYYY-MM')`, `closing_date (DATE NOT NULL)`, `due_date (DATE NOT NULL)`, `status (ENUM: 'open' | 'closed' | 'partially_paid' | 'paid')`, `version`, `created_at`, `updated_at`.
  - *Constraints:* `UNIQUE (credit_card_id, billing_month)`. `due_date` é persistido por ciclo, impedindo que alterações futuras em `credit_cards.due_day` ocultem compras antigas (`BR-008`).
- **`invoice_payments`**: `id (PK)`, `user_id`, `invoice_id (FK credit_card_invoices)`, `account_id (FK accounts)`, `transaction_id (FK transactions UNIQUE)`, `payment_type (ENUM: 'full' | 'specific_items' | 'generic_partial')`, `amount_cents (BIGINT CHECK > 0)`, `paid_date (DATE NOT NULL)`, `paid_at (TIMESTAMPTZ NOT NULL)`.

### 2.4 Livro-Razão Unificado (`MOD-002`)
- **`transactions`**: `id (PK)`, `user_id`, `kind (ENUM: 'income' | 'expense' | 'refund' | 'transfer' | 'balance_adjustment' | 'yield')`, `direction (ENUM: 'in' | 'out')`, `scope (ENUM: 'personal' | 'business')`, `status (ENUM: 'pending' | 'paid')`, `amount_cents (BIGINT CHECK > 0)`, `description (TEXT NOT NULL)`, `notes (TEXT)`, `due_date (DATE NOT NULL)`, `pessimistic_due_date (DATE)`, `paid_at (TIMESTAMPTZ)`, `paid_date (DATE)`, `account_id (FK accounts)`, `credit_card_id (FK credit_cards)`, `invoice_id (FK credit_card_invoices)`, `category_id (FK categories)`, `transfer_group_id (UUID)`, `installment_group_id (UUID)`, `installment_number (SMALLINT)`, `installment_total (SMALLINT)`, `recurrence_id (FK recurrences ON DELETE SET NULL)`, `recurrence_occurrence_date (DATE)`, `sale_id (FK sales ON DELETE CASCADE)`, `sale_amortization_id (FK sale_amortizations ON DELETE CASCADE)`, `invoice_payment_id (FK invoice_payments ON DELETE SET NULL)`, `version`, `created_at`, `updated_at`.
  - *Constraints:*
    - `CHECK ((status = 'paid') = (paid_at IS NOT NULL AND paid_date IS NOT NULL))`
    - `CHECK (kind <> 'transfer' OR transfer_group_id IS NOT NULL)`
    - `CHECK (account_id IS NOT NULL OR credit_card_id IS NOT NULL)`
    - `UNIQUE (recurrence_id, recurrence_occurrence_date) WHERE recurrence_id IS NOT NULL` (materialização idempotente — `BR-011`).

### 2.5 Categorias, Recorrências e Orçamentos (`MOD-005`)
- **`categories`**: `id (PK)`, `user_id`, `name`, `type (ENUM: 'income' | 'expense' | 'both')`, `scope (ENUM: 'personal' | 'business')`, `color_token (TEXT)`, `icon (TEXT)`, `archived_at`, `version`, `created_at`, `updated_at`.
- **`recurrences`**: `id (PK)`, `user_id`, `kind (ENUM: 'income' | 'expense')`, `scope (ENUM: 'personal' | 'business')`, `description`, `amount_cents (BIGINT CHECK > 0)`, `frequency (ENUM: 'monthly' | 'yearly')`, `expected_day (SMALLINT CHECK 1..31)`, `pessimistic_day (SMALLINT CHECK 1..31)`, `start_date (DATE NOT NULL)`, `end_date (DATE)`, `account_id (FK accounts)`, `credit_card_id (FK credit_cards)`, `category_id (FK categories)`, `active (BOOLEAN NOT NULL DEFAULT true)`, `allocation_rules (JSONB NOT NULL DEFAULT '[]')`, `version`, `created_at`, `updated_at`.
- **`budgets`**: `id (PK)`, `user_id`, `budget_kind (ENUM: 'expense_cap' | 'savings_goal')`, `scope (ENUM: 'all' | 'personal' | 'business')`, `category_id (FK categories)`, `target_account_id (FK accounts)`, `mode (ENUM: 'fixed_cents' | 'percent_of_expected_income')`, `target_value (BIGINT CHECK > 0)`, `active (BOOLEAN NOT NULL DEFAULT true)`, `version`, `created_at`, `updated_at`.

### 2.6 Camada Comercial Enxuta (`MOD-007`)
- **`catalog_items`**: `id (PK)`, `user_id`, `name`, `item_type (ENUM: 'product' | 'service')`, `default_price_cents (BIGINT CHECK >= 0)`, `active (BOOLEAN NOT NULL DEFAULT true)`, `version`, `created_at`, `updated_at`.
- **`clients`**: `id (PK)`, `user_id`, `name`, `phone (TEXT)`, `notes (TEXT)`, `archived_at`, `version`, `created_at`, `updated_at`.
- **`sales`**: `id (PK)`, `user_id`, `client_id (FK clients)`, `payment_mode (ENUM: 'cash' | 'credit_fiado')`, `status (ENUM: 'paid' | 'partially_paid' | 'pending')`, `sale_date (DATE NOT NULL)`, `due_date (DATE)`, `total_amount_cents (BIGINT CHECK > 0)`, `paid_amount_cents (BIGINT NOT NULL DEFAULT 0)`, `notes`, `version`, `created_at`, `updated_at`.
  - *Constraints:* `CHECK (paid_amount_cents >= 0 AND paid_amount_cents <= total_amount_cents)` (garante `BR-007` no banco).
- **`sale_items`**: `id (PK)`, `user_id`, `sale_id (FK sales ON DELETE CASCADE)`, `catalog_item_id (FK catalog_items ON DELETE SET NULL)`, `item_name_snapshot (TEXT NOT NULL)`, `item_type_snapshot (ENUM: 'product' | 'service')`, `quantity (INTEGER CHECK > 0)`, `unit_price_cents (BIGINT CHECK >= 0)`, `line_total_cents (BIGINT CHECK >= 0)`.
- **`sale_amortizations`**: `id (PK)`, `user_id`, `sale_id (FK sales ON DELETE CASCADE)`, `account_id (FK accounts)`, `amount_cents (BIGINT CHECK > 0)`, `paid_date (DATE NOT NULL)`, `paid_at (TIMESTAMPTZ NOT NULL)`, `notes`, `created_at`.

### 2.7 Notificações, Web Push e Indicadores (`MOD-008`)
- **`notification_preferences`**: `user_id (PK FK users)`, `upcoming_expense_enabled (BOOLEAN)`, `upcoming_expense_days (SMALLINT)`, `invoice_alerts_enabled (BOOLEAN)`, `invoice_days_before (SMALLINT)`, `fiado_alerts_enabled (BOOLEAN)`, `fiado_days_before (SMALLINT)`, `overdue_income_enabled (BOOLEAN)`, `push_enabled (BOOLEAN)`, `version`, `updated_at`.
- **`notifications`**: `id (PK)`, `user_id`, `alert_type (TEXT NOT NULL)`, `dedup_key (TEXT NOT NULL)`, `title (TEXT NOT NULL)`, `body (TEXT NOT NULL)`, `target_route (TEXT NOT NULL)`, `read_at (TIMESTAMPTZ)`, `created_at`, `UNIQUE (user_id, dedup_key)`.
- **`push_subscriptions`**: `id (PK)`, `user_id`, `endpoint (TEXT UNIQUE NOT NULL)`, `p256dh (TEXT NOT NULL)`, `auth (TEXT NOT NULL)`, `user_agent (TEXT)`, `created_at`, `last_used_at`.
- **`economic_indicators`**: `code (TEXT PK — ex.: 'CDI_ANNUAL')`, `rate_bps (INTEGER NOT NULL)`, `reference_date (DATE NOT NULL)`, `fetched_at (TIMESTAMPTZ NOT NULL)`.

---

## 3. Fronteiras de Atomicidade ACID (`DB-TX-001`)

Todas as mutações compostas abaixo executam obrigatoriamente em **transação SQL única** (`BEGIN ... COMMIT`, com registro da `idempotency_key` dentro da mesma transação):

1. **Transferência (`BR-003`):** cria/edita/remove as duas pernas (`transfer_group_id`) + bloqueia se a conta origem for `bills_pocket` e o saldo resultante ficar abaixo de `Σ(reservas)` (`SELECT ... FOR UPDATE` na conta).
2. **Quitação de despesa ou fatura (`BR-004`):** atualiza `status = 'paid'`, `paid_date`, `paid_at`; se quitada pela `bills_pocket` vinculada, consome a reserva; se quitada por **outra conta**, libera a reserva automaticamente.
3. **Reserva / redução / desreserva (`REQ-006`):** `SELECT ... FOR UPDATE` na `bills_pocket`, verifica `Σ(reservas) <= saldo_atual` e atualiza `expense_reservations`; alterações de valor da despesa/fatura reequilibram automaticamente excedente de volta ao saldo disponível da mesma caixinha.
4. **Pagamento parcial genérico ou de itens da fatura (`BR-008`):** insere `invoice_payments`, cria transação `out` na conta, atualiza `credit_card_invoices.status` e reequilibra eventual reserva na fatura.
5. **Ações em lote (`REQ-009`):** quitação ou reserva múltipla executa em modo *all-or-nothing* dentro de uma única transação com `idempotency_key`.
6. **Criar, editar ou excluir venda (`BR-007`):** mantém consistência entre `sales`, `sale_items` e a transação de entrada à vista (ou bloqueia edição se `novo_total < paid_amount_cents`).
7. **Registrar ou estornar amortização de fiado (`BR-006`, `BR-007`):** cria/exclui `sale_amortizations`, cria/exclui a transação `income` vinculada e recalcula `sales.paid_amount_cents` e `sales.status`.
8. **Distribuição de entrada recorrente (`REQ-010`):** executa todas as transferências e reservas confirmadas da folha de sugestão em uma única transação.
9. **Lançamento de rendimento com destino em `bills_pocket` (`BR-003`, `BR-004`, `BR-009`):** executa em transação SQL única com `idempotency_key` (`accounts.yield`) e `SELECT ... FOR UPDATE` em ordem determinística nas contas envolvidas (e no alvo `transactions` ou `credit_card_invoices` quando `apply_reservation`), validando todas as pré-condições antes de gravar: cria a transação `kind = 'yield'` (`direction = 'in'`) na `bills_pocket` e, conforme o destino escolhido, (a) mantém o valor livre na caixinha (`keep_in_pocket`), (b) cria o par atômico `kind = 'transfer'` (`transfer_group_id`) após validar `Σ(reservas) <= saldo_atual` sobre o saldo pós-rendimento (`transfer`), ou (c) executa upsert atômico em `expense_reservations` (via `uq_res_pocket_tx` / `uq_res_pocket_invoice`, somando `min(yield, uncovered)` e incrementando `version`) mantendo eventual excedente livre e preservando `Σ(reservas) <= saldo_atual` (`apply_reservation`). Qualquer falha provoca rollback integral sem gravar rendimento, transferência, reserva ou chave de idempotência.

---

## 4. Plano de Índices SARGable e Garantias de `p95 ≤ 500 ms` (`DB-IDX-001`)

| Índice | Tabela | Colunas / Filtro Parcial | Consultas Aceleradas |
| :--- | :--- | :--- | :--- |
| `idx_tx_paid_month` | `transactions` | `(user_id, paid_date DESC, scope, kind) WHERE status = 'paid'` | Resumo Mensal Consolidado, Entradas/Despesas por Categoria, Evolução 6/12m, *Wrapped* e Raio-X Comercial. |
| `idx_tx_pending_due` | `transactions` | `(user_id, due_date ASC) WHERE status = 'pending'` | Card do Dia (`REQ-016`), Radar de Vencimentos, *Livre para Gastar* 60 dias (`BR-005`) e Cron de Alertas. |
| `idx_tx_account_paid` | `transactions` | `(user_id, account_id, direction) INCLUDE (amount_cents) WHERE status = 'paid' AND account_id IS NOT NULL` | Cálculo *index-only scan* de saldos atuais de todas as contas/caixinhas (`< 3 ms`). |
| `idx_tx_invoice` | `transactions` | `(user_id, invoice_id) WHERE invoice_id IS NOT NULL` | Totais de faturas, limite disponível e ordenação da *Wallet* de Cartões. |
| `idx_tx_extract_cursor` | `transactions` | `(user_id, COALESCE(paid_date, due_date) DESC, id DESC)` | Paginação por cursor do Extrato (`/extrato`) sem `OFFSET` custoso. |
| `idx_tx_transfer_group` | `transactions` | `(user_id, transfer_group_id) WHERE transfer_group_id IS NOT NULL` | Edição/estorno atômico das duas pernas de transferência. |
| `idx_res_pocket` | `expense_reservations` | `(user_id, bills_pocket_account_id)` | Soma instantânea de reservas ativas por *Caixinha de Contas* e verificação de saldo livre. |
| `idx_sales_open_fiado` | `sales` | `(user_id, due_date ASC) WHERE status <> 'paid'` | Lista de fiados em aberto/vencidos e Cron de Alertas. |
| `idx_amort_paid_date` | `sale_amortizations` | `(user_id, paid_date DESC, sale_id)` | Faturamento comercial por regime de caixa e Top Clientes/Produtos (`BR-006`). |
| `idx_notif_unread` | `notifications` | `(user_id, created_at DESC) WHERE read_at IS NULL` | Badge do sino global e Central de Notificações (`REQ-014`). |
