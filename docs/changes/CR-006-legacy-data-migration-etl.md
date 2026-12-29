---
doc_id: CR-006
title: Migração histórica completa com saneamento ETL dos dados do legado (Alternativa A)
status: verified
normative: false
owner_scope: change-management
change_level: 2
depends_on:
  - GOV-006
  - PRD-001
  - PRD-002
  - PRD-004
  - DB-001
last_updated: 2026-12-28
---

# Solicitação de Mudança `CR-006` — Migração Histórica Completa com Saneamento ETL (Legado → Canário 1.0)

> **Política de privacidade no repositório:** Este documento segue rigorosamente o princípio de minimização de dados sensíveis no Git. Nenhum e-mail, telefone, nome de cliente ou descrição privada de lançamento foi transcrito aqui; todas as análises são referenciadas por UUIDs/prefixos, papéis contábeis, categorias e agregados financeiros.

---

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** Banco de dados operacional (dry-run em Postgres local via Docker + cutover futuro no Neon Postgres `aws-sa-east-1`), camada de ETL pós-MVP (`NFR-MIG-001` / `NFR-MIG-002`).
- **Contexto / Necessidade:** O MVP do Canário 1.0 foi entregue de forma 100% independente do esquema do sistema legado (`NFR-MIG-001`). Para a virada de uso (*cutover*) com o histórico real do titular (Alternativa A — migração histórica completa com saneamento), é necessário especificar e construir um pipeline ETL idempotente que:
  1. Isole estritamente o titular único (`ALLOWED_USER_EMAIL`), descartando os outros 11 usuários presentes no backup do banco legado;
  2. Saneie estruturalmente as dívidas contábeis do legado (transferências codificadas em `notes` que inflavam entradas/saídas, ajustes de saldo, rendimentos, timestamps UTC cruzando fronteira de dia/mês e compras de cartão pagas sem entidade de fatura/pagamento);
  3. Respeite todas as constraints reais do esquema `DB-001` (`src/server/db/schema/**`) e preserve com **0 centavos de divergência** o saldo histórico de 100% das contas (`BR-002`, `NFR-MIG-002`).
- **Fonte inspecionada (estritamente somente-leitura, fora do Git):** Backup integral exportado em `2026-12-28T21:39:01-03:00` (`manifest.json` com verificação `count=exact`: 19 tabelas públicas, 537 registros totais, 12 registros em `auth_users.json`).

### 1.1 Isolamento do Titular e Volumetria Real

No backup legado, apenas 1 dos 12 `user_id` contém o histórico operacional real do titular (`legacy_user_id = 8068a978-6502-4607-8608-631b6bc7f5df`, correspondente ao `ALLOWED_USER_EMAIL` produtivo; os demais 11 usuários, incluindo 2 contas secundárias vazias com `0` transações e `0` vendas, serão integralmente descartados).

| Tabela no Legado | Total no Backup (12 usuários) | Registros do Titular (`8068a978-...`) | Destino no Canário 1.0 (`DB-001`) |
| :--- | :---: | :---: | :--- |
| `accounts` | 20 | **5** | `accounts` (5 linhas) |
| `credit_cards` | 4 | **2** | `credit_cards` (2 linhas) + `credit_card_invoices` (8 ciclos sintetizados) + `invoice_payments` (4 pagamentos sintetizados) |
| `categories` | 134 | **15** | `categories` (15 linhas) |
| `recurrences` | 5 | **4** | `recurrences` (4 linhas) |
| `transactions` | 187 | **176** | `transactions` (176 originais saneadas + 4 transações de caixa `cashTx` de pagamento de fatura = **180 linhas**) |
| `clients` | 27 | **18** | `clients` (18 linhas) |
| `products` | 39 | **4** | `catalog_items` (4 linhas — todas `service`, sem estoque) |
| `sales` | 41 | **31** | `sales` (31 linhas: 29 `cash` + 2 `credit_fiado` quitadas) |
| `sale_items` | 54 | **48** | `sale_items` (48 linhas vinculadas às 31 vendas do titular) |
| `sale_amortizations` | 2 | **2** | `sale_amortizations` (2 linhas) |
| `business_profiles` | 12 | **1** | Campos `business_mode_enabled` e `business_display_name` em `users` |
| `user_notification_preferences` | 1 | **1** | `notification_preferences` (1 linha) |
| `business_message_settings` | 2 | **1** | **Descartada** (`PRD-001`: WhatsApp/Pix removidos no 1.0) |
| `client_subscriptions` | 4 | **0** | **Descartada** (`PRD-001`) — 0 registros do titular |
| `subscription_invoices` | 5 | **0** | **Descartada** (`PRD-001`) — 0 registros do titular |
| `subscription_plans` | 0 | **0** | **Descartada** (`PRD-001`) — 0 registros |
| `service_products` | 0 | **0** | **Descartada** (`PRD-001`) — 0 registros |
| `notifications` | 0 | **0** | Vazia (0 registros) |
| `push_subscriptions` | 0 | **0** | Vazia (0 registros; reinscrita pelo dispositivo no PWA 1.0) |

### 1.2 Auditoria Completa das 176 Transações do Titular (`BR-003`)

Classificação exaustiva das 176 transações originais do titular (`155` pagas + `21` pendentes):

| `kind` no Canário 1.0 | Quantidade | `direction` | Regras de Identificação no Legado | Observações de Auditoria |
| :--- | :---: | :---: | :--- | :--- |
| `income` | **67** | `in` | `type = 'income'` sem prefixo especial em `notes` | Inclui 29 receitas de vendas à vista, 2 amortizações de fiado, 6 ocorrências de receitas recorrentes (3 pagas, 3 pendentes) e 30 receitas avulsas. |
| `expense` | **55** | `out` | `type = 'expense'` sem prefixo especial em `notes` | Inclui 16 itens de cartão de crédito (5 pagos, 11 pendentes), 14 ocorrências de despesas recorrentes (7 pagas, 7 pendentes) e 25 despesas avulsas. |
| `refund` | **0** *(padrão)* | `in` | Nenhum lançamento marcado explicitamente como estorno/reembolso no legado | Existem lançamentos avulsos de `income` com descrições sugestivas de troco/reembolso/crédito (detalhados ao decisor fora do Git) — ver Seção 5 (Decisões pendentes). |
| `transfer` | **14** *(7 pares)* | 7 `out` + 7 `in` | `notes` iniciando com `[Transferência]` | **100% pareadas** (mesma `due_date`, mesmo `amount`, contas distintas e mesma anotação de origem → destino). **0 transferências órfãs.** |
| `balance_adjustment` | **8** | 3 `in` + 5 `out` | `notes` iniciando com `[Ajuste de Saldo]` | Neutras por `BR-003`. Dois pares de ajustes manuais em datas próximas (`2026-11-25` e `2026-12-12`) têm valores diferentes em centavos (`R$ 1,43` vs `R$ 1,44` e `R$ 999,78` vs `R$ 1.000,00`), confirmando reconciliação manual de saldo e mantendo classificação `balance_adjustment`. |
| `yield` | **32** | `in` | `notes` iniciando com `[Rendimento]` | Distribuídos entre: conta `operational` principal (20 txs / `R$ 7,75`), `emergency_reserve` (8 txs / `R$ 1,20`), `bills_pocket` (2 txs / `R$ 2,96`) e `goal_pocket` (2 txs / `R$ 0,97`). Total: `R$ 12,88`. |
| **Total Legado** | **176** | — | — | + **4 `cashTx` sintetizadas** de pagamento de fatura (`invoice_payments`) = **180 registros** em `transactions` no 1.0. |

### 1.3 Comparativo Mensal (Legado Bruto vs. Pós-Saneamento `BR-003` + `America/Sao_Paulo`)

> **Nota sobre fuso horário (`BR-001`):** Das 155 transações pagas, **28** apresentavam divergência de data entre `paid_at` em UTC e `paid_date` em `America/Sao_Paulo`, sendo **1 cruzamento de fronteira mensal** (`92469cc8-...`, `R$ 30,00`, `paid_at = 2026-11-01T00:01:14.375Z` → `paid_date = 2026-10-31` em São Paulo).

| Mês (`YYYY-MM`) | Entradas Legado (UTC bruto) | Saídas Legado (UTC bruto) | Entradas Saneadas (`BR-003`, SP) | Saídas Saneadas (`BR-003`, SP) | Balanço Saneado | Volume Removido de Entradas/Saídas (`BR-003`) |
| :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| `2026-10` | R$ 1.682,55 | R$ 1.461,64 | **R$ 1.709,55** | **R$ 1.461,64** | **+R$ 247,91** | `yield`: R$ 2,48; `adj_in`: R$ 0,52; ajuste TZ (`+R$ 30,00` vindo de Nov/UTC) |
| `2026-11` | R$ 2.617,19 | R$ 3.382,78 | **R$ 2.568,80** | **R$ 3.261,04** | **-R$ 692,24** | `yield`: R$ 4,44; `adj_in`: R$ 13,95; `adj_out`: R$ 121,74; ajuste TZ (`-R$ 30,00` movido p/ Out/SP) |
| `2026-12` | R$ 7.434,91 | R$ 5.016,83 | **R$ 4.585,96** | **R$ 2.174,06** | **+R$ 2.411,90** | `transfer`: R$ 1.842,99 (cada lado); `yield`: R$ 5,96; `adj_in`: R$ 1.000,00; `adj_out`: R$ 999,78 |

*Observação:* Em `2026-12`, o legado inflava artificalmente as entradas em **+R$ 2.848,95** (+62%) e as saídas em **+R$ 2.842,77** (+131%) por somar transferências entre caixinhas, ajustes de saldo e rendimentos como receitas/despesas operacionais.

### 1.4 Reconciliação de Saldos por Conta (`BR-002`)

| Conta (ID / Papel no 1.0) | Saldo Inicial | Saldo Legado | Saldo Canário 1.0 | Divergência |
| :--- | ---: | ---: | ---: | :---: |
| `6ca6c66c-...` (`operational`) | R$ 592,88 | R$ 1,49 | **R$ 1,49** | **0 centavos** |
| `70ce0b51-...` (`operational`) | R$ 0,00 | R$ 5,00 | **R$ 5,00** | **0 centavos** |
| `82dadc33-...` (`bills_pocket`) | R$ 0,00 | R$ 1.377,97 | **R$ 1.377,97** | **0 centavos** |
| `e1182edd-...` (`emergency_reserve`) | R$ 120,00 | R$ 200,85 | **R$ 200,85** | **0 centavos** |
| `e71a2290-...` (`goal_pocket`) | R$ 0,00 | R$ 1.000,97 | **R$ 1.000,97** | **0 centavos** |
| **Patrimônio Total Consolidado** | **R$ 712,88** | **R$ 2.586,28** | **R$ 2.586,28** | **0 centavos** |

### 1.5 Verificação de Módulos Descartados (`PRD-001`)

- **`client_subscriptions` e `subscription_invoices`:** **0 registros** para o `user_id` do titular (todos os 4 e 5 registros existentes pertencem a outros usuários). Impacto no saldo real: **R$ 0,00**.
- **Estoque e Composição de Peças (`products.cost_price`, `stock_quantity`, `min_stock`, `service_products`, `sale_items.is_service_component`, `unit_cost`):** Os 4 itens de catálogo do titular são `service` com `cost_price = 0`, `stock_quantity = 0` e `0` registros em `service_products`; todos os 48 `sale_items` têm `is_service_component = false`, `parent_service_id = null` e `unit_cost = 0`. Impacto no saldo real: **R$ 0,00**.
- **`business_message_settings` e colunas de CRM descartadas (`clients.cpf`, `clients.birth_date`, `clients.last_contacted_at`):** Os 18 clientes do titular têm `0` CPFs e `0` datas de nascimento preenchidas; `business_message_settings` é descartada sem impacto financeiro.

---

## 2. Incompatibilidades Estruturais Comprovadas no Esquema Real (`DB-001` / `src/server/**`)

A inspeção do esquema real do Canário 1.0 revelou **5 pontos críticos** que causariam violação de constraint SQL ou distorção contábil se os dados legados fossem copiados diretamente sem saneamento:

1. **Cartão de crédito com `closing_day = 29` viola constraint atual `1..28`:**
   - **Código real:** [`src/server/db/schema/cards.ts:43-44`](../../src/server/db/schema/cards.ts#L43-L44) impõe `CHECK (closing_day >= 1 AND closing_day <= 28)` e `due_day <= 28`; [`src/domain/cards.ts:22-71`](../../src/domain/cards.ts#L22-L71), [`src/domain/contracts/cards.ts:23-27`](../../src/domain/contracts/cards.ts#L23-L27) e [`src/web/features/cards/card-sheets.tsx:147-150`](../../src/web/features/cards/card-sheets.tsx#L147-L150) replicam o teto `28`.
   - **Dado real:** O cartão `fe692b8b-c3af-49e3-97dd-a0712a6be315` possui `closing_day = 29`, `due_day = 4`.
   - **Decisão aprovada:** Expandir `closing_day` e `due_day` para `1..31` (alinhado a `recurrences.expected_day BETWEEN 1 AND 31`) via migration Drizzle + clamp automático ao último dia do mês em meses curtos (ex.: `29` em fevereiro não bissexto → dia `28`), preservando `closing_day = 29` fielmente no ETL e na UI.
2. **Itens de cartão já pagos no legado misturam `account_id` e `credit_card_id` na mesma linha:**
   - **Código real:** Em [`src/server/modules/cards/service.ts:1065-1124`](../../src/server/modules/cards/service.ts#L1065-L1124), o pagamento de fatura cria uma transação de caixa `cashTx` (`account_id = payingAccount`, `credit_card_id = NULL`, `invoice_id = NULL`, `category_id = NULL`) vinculada a `invoice_payments`, enquanto os itens do cartão permanecem com `account_id = NULL`, `credit_card_id IS NOT NULL`, `invoice_id IS NOT NULL` e `invoice_payment_id = paymentRow.id`. Adicionalmente, [`src/server/modules/dashboard/service.ts:342`](../../src/server/modules/dashboard/service.ts#L342) filtra `paid_evolution` por `t.credit_card_id IS NULL` e [`src/server/modules/cards/invoice-helpers.ts:268-288`](../../src/server/modules/cards/invoice-helpers.ts#L268-L288) calcula limite usado comparando itens da fatura contra `invoice_payments`.
   - **Dado real:** Os 5 itens de cartão já pagos no legado possuem simultaneamente `credit_card_id IS NOT NULL` e `account_id = 6ca6c66c-...`. Sem desmembrá-los em `credit_card_invoices` + `invoice_payments` + `cashTx`, o Dashboard omitiria essas despesas do Consolidado Mensal e a Wallet de Cartões consideraria as faturas antigas em aberto.
3. **Vendas `on_credit` (fiado) quitadas sem `due_date` violam constraint de `sales`:**
   - **Código real:** [`src/server/db/schema/commercial.ts:89-90`](../../src/server/db/schema/commercial.ts#L89-L90) impõe `CHECK (payment_mode <> 'credit_fiado' OR due_date IS NOT NULL)`.
   - **Dado real:** As 2 vendas `on_credit` do titular (`119d1224-...` e `71081455-...`, ambas já `paid` via `sale_amortizations`) possuem `due_date = NULL`.
   - **Saneamento necessário:** Preencher `due_date` com a data da venda normalizada em `America/Sao_Paulo` (`sale_date` SP: `2026-11-05` e `2026-12-04`), satisfazendo a constraint sem alterar o status `paid`.
4. **Valores de `account_role` e `cdi_percent_bps` divergentes:**
   - **Código real:** [`src/domain/ledger.ts:5-10`](../../src/domain/ledger.ts#L5-L10) define `ACCOUNT_ROLES = ['operational', 'bills_pocket', 'goal_pocket', 'emergency_reserve']` e [`src/domain/ledger.ts:42-44`](../../src/domain/ledger.ts#L42-L44) limita projeção CDI (`isYieldSupportedRole`) a `goal_pocket` e `emergency_reserve`. O banco usa `cdi_percent_bps` em *basis points* (`120%` → `12000`, [`src/server/db/schema/accounts.ts:29`](../../src/server/db/schema/accounts.ts#L29)).
   - **Dado real:** O legado usa `pocket_bills` → `bills_pocket` e `pocket_goal` → `goal_pocket`, e tinha `yield_rate = 120`/`115` em contas `operational` e `bills_pocket`.
5. **Obrigatoriedade de `recurrences.start_date` e `transactions.recurrence_occurrence_date`:**
   - **Código real:** [`src/server/db/schema/planning.ts:44`](../../src/server/db/schema/planning.ts#L44) exige `start_date DATE NOT NULL`; [`src/server/db/schema/transactions.ts:84-86`](../../src/server/db/schema/transactions.ts#L84-L86) impõe índice único parcial `UNIQUE (recurrence_id, recurrence_occurrence_date)`.
   - **Dado real:** As 4 recorrências não possuem `start_date` no legado; suas 20 transações vinculadas não possuem `due_date` duplicado dentro da mesma recorrência, permitindo derivar `start_date = MIN(due_date)` e `recurrence_occurrence_date = due_date` com 100% de consistência.

---

## 3. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 2 (Evolução Pós-MVP)** — não altera regras contábeis (`BR-*`); expande a faixa permitida de `credit_cards.closing_day`/`due_day` de `1..28` para `1..31` com clamp de fim de mês (migration + domínio + validação UI) e adiciona script CLI de ETL idempotente, suíte de testes de integração contra Postgres local (Docker) e relatório automático de reconciliação.
- **Papéis da Onda 3 envolvidos:**
  - `AGT-BE-001` (*Backend & Domain Engineer*): migration Drizzle + ajuste `1..31` com clamp em `src/domain/cards.ts`, `src/domain/contracts/cards.ts` e `src/server/db/schema/cards.ts`, implementação do pipeline ETL em `scripts/migrate-legacy-data.ts` (ou `src/server/migration/**` + CLI) e testes de reconciliação/idempotência em `tests/integration/legacy-migration.test.ts`;
  - `AGT-FE-001` (*Frontend & PWA Engineer*): ajuste da validação/limite `1..31` em `src/web/features/cards/card-sheets.tsx`;
  - `AGT-QA-001` (*QA & UI Auditor*): validação independente do dry-run em Postgres local (incluindo verificação visual/funcional das telas do app carregadas com os dados migrados em Desktop e Mobile `390px` antes do cutover no Neon).
- **Módulos / Telas / Specs afetados:**
  - `drizzle/**` (nova migration `0006` ampliando `credit_cards` `closing_day`/`due_day` para `1..31`), `src/domain/cards.ts`, `src/domain/contracts/cards.ts`, `src/server/db/schema/cards.ts`, `src/web/features/cards/card-sheets.tsx` e novo pipeline ETL (`scripts/migrate-legacy-data.ts` + `src/server/migration/**`);
  - Validação funcional pós-dry-run cobrindo Dashboard (`REQ-001`), Contas/Caixinhas (`REQ-005`/`006`), Cartões/Faturas (`REQ-007`), Extrato (`REQ-009`), Recorrências (`REQ-010`), Comercial (`REQ-012`) e Wrapped (`REQ-013`).
- **Riscos de regressão e operação:**
  - **Risco 1 (Duplicidade em reexecução):** Mitigado preservando UUIDs originais do legado + gerando UUIDs v5 determinísticos para entidades sintetizadas (`transfer_group_id`, `credit_card_invoices`, `invoice_payments`, `cashTx`) com `ON CONFLICT DO UPDATE` dentro de transação SQL única (`BEGIN ... COMMIT`).
  - **Risco 2 (Divergência de `user_id` no Neon):** O titular pode já existir na tabela `users` do Neon com UUID gerado pelo primeiro login Google OAuth (`src/server/auth/service.ts`). Mitigado resolvendo `target_user_id` dinamicamente via lookup/upsert por `ALLOWED_USER_EMAIL`, nunca assumindo que `users.id == legacy_user_id`.
  - **Risco 3 (Vazamento de dados sensíveis no Git):** Mitigado mantendo o diretório de backup estritamente fora do repositório (`/home/alexandrerangel/Backups/canario-legacy/`), passando-o por flag `--backup-dir` em tempo de execução e usando apenas fixtures sintéticas/anonimizadas nos testes versionados no Git.
  - **Risco 4 (Escrita acidental no Neon durante testes):** Mitigado exigindo flag explícita `--confirm-production` quando `DATABASE_URL` não for `localhost`/`127.0.0.1` e suportando modo `--dry-run` (executa toda a carga + reconciliação e faz `ROLLBACK` ao final).

---

## 4. Proposta de Solução (Mapeamento Entidade a Entidade e Arquitetura do ETL)

### 4.1 Mapeamento Entidade a Entidade (Legado → `DB-001`)

Ordem topológica estrita dentro de uma **única transação ACID** (`BEGIN ... COMMIT`):

1. **`users` + `notification_preferences`:**
   - Lookup/UPSERT em `users` por `--target-email` (`ALLOWED_USER_EMAIL`), atualizando `business_mode_enabled = business_profiles.has_business` (`true`) e `business_display_name = business_profiles.business_name`.
   - UPSERT em `notification_preferences` (por `user_id`): `upcoming_expense_enabled = notify_bills`, `upcoming_expense_days = MAX(notify_days_before)` (`3`), `invoice_alerts_enabled = notify_bills`, `invoice_days_before = 3`, `fiado_alerts_enabled = notify_credits`, `fiado_days_before = 3`, `overdue_income_enabled = true`, `push_enabled = false` (até inscrição real no PWA 1.0).
2. **`accounts` (5 registros, preservando UUIDs originais):**
   - `role`: `operational → operational`, `pocket_bills → bills_pocket`, `pocket_goal → goal_pocket`, `emergency_reserve → emergency_reserve`.
   - `initial_balance_cents = Math.round(initial_balance * 100)`.
   - `cdi_percent_bps`: `Math.round(yield_rate * 100)` (`12000`) apenas quando `role IN ('goal_pocket', 'emergency_reserve')`; `NULL` para `operational` e `bills_pocket`.
   - `target_amount_cents`: `emergency_target_amount` em centavos se `> 0`, senão `NULL`.
3. **`credit_cards` (2 registros, preservando UUIDs originais):**
   - `limit_cents = Math.round(credit_limit * 100)`.
   - `closing_day` e `due_day`: preservados exatamente (`1..31`, incluindo `closing_day = 29` no cartão `fe692b8b-...`), após migration ampliando a constraint `CHECK` de `1..28` para `1..31` com clamp de fim de mês no domínio (`src/domain/cards.ts`).
   - `default_account_id = 6ca6c66c-37c8-4c4e-a5f1-2c8525583c7e` (conta operacional principal — `BR-008`).
4. **`credit_card_invoices` (8 ciclos sintetizados com UUID v5 determinístico):**
   - Agrupa os 16 itens de cartão por `(credit_card_id, billing_month = due_date.slice(0, 7))`:
     - Cartão `365e4a86-...`: 7 faturas (`2026-11` e `2026-12` → `paid`; `2027-01` a `2027-05` → `open`).
     - Cartão `fe692b8b-...`: 1 fatura (`2026-12` → `paid`).
   - `due_date`: preservado exatamente do legado; `closing_date`: calculado pelo ciclo do cartão (`buildInvoiceCycleDates` em `src/domain/cards.ts`, respeitando fechamento anterior ao vencimento).
5. **`categories` (15 registros, preservando UUIDs originais):**
   - Mapeia `name`, `type`, `scope`, `color → color_token`, `icon`.
6. **`recurrences` (4 registros, preservando UUIDs originais):**
   - `kind = type`, `scope`, `description`, `amount_cents`, `frequency = 'monthly'`, `expected_day = due_day`, `pessimistic_day = NULL`, `start_date = MIN(due_date)` das transações vinculadas, `account_id`, `credit_card_id`, `category_id`, `active`, `allocation_rules = []`.
7. **`catalog_items` (4 registros) e `clients` (18 registros), preservando UUIDs originais:**
   - `products → catalog_items`: `name`, `item_type = type` (`service`), `default_price_cents`, `active`. Descarta `cost_price`, `stock_quantity`, `min_stock`.
   - `clients → clients`: `name`, `phone`, `notes`. Descarta `cpf`, `birth_date`, `last_contacted_at`.
8. **`sales` (31), `sale_items` (48) e `sale_amortizations` (2), preservando UUIDs originais:**
   - `sales`: `payment_mode = (payment_method === 'on_credit' ? 'credit_fiado' : 'cash')`, `status`, `sale_date` normalizado em `America/Sao_Paulo`, `due_date = legacy.due_date ?? sale_date_sp` (para `credit_fiado`), `total_amount_cents`, `paid_amount_cents`, `notes`.
   - `sale_items`: `sale_id`, `catalog_item_id = product_id`, `item_name_snapshot = product_name`, `item_type_snapshot` (do produto correspondente, `service`), `quantity`, `unit_price_cents`, `line_total_cents = quantity * unit_price_cents`. Descarta `unit_cost`, `is_service_component`, `parent_service_id`.
   - `sale_amortizations`: `sale_id`, `account_id`, `amount_cents`, `paid_at = amortized_at`, `paid_date = toSaoPauloDate(amortized_at)`, `notes`.
9. **`transactions` (176 originais + 4 `cashTx` = 180) e `invoice_payments` (4):**
   - **Normalização de datas (`BR-001`):** para todas as transações `is_paid = true`, `status = 'paid'`, `paid_at = legacy.paid_at`, `paid_date = toSaoPauloDate(legacy.paid_at)`; para `is_paid = false`, `status = 'pending'`, `paid_at = NULL`, `paid_date = NULL`.
   - **Limpeza de `notes` (`DB-001`):** remover tags técnicas legadas (`[Transferência] ...`, `[Ajuste de Saldo] ...`, `[Rendimento] ...`, `[PAGAMENTO_ADIANTADO]`) ou normalizar para `NULL` quando a nota era puramente técnica.
   - **Transferências (`14` registros → `7` grupos):** `kind = 'transfer'`, `direction = 'out' | 'in'`, `category_id = NULL`, `transfer_group_id = uuidv5(NS, sortedPairIds)`.
   - **Ajustes de saldo (`8` registros):** `kind = 'balance_adjustment'`, `direction = 'out' | 'in'`, `category_id = NULL`.
   - **Rendimentos (`32` registros):** `kind = 'yield'`, `direction = 'in'`, `category_id = NULL`.
   - **Vínculos comerciais:** nas 29 transações vinculadas a `sales.transaction_id`, preencher `sale_id`; nas 2 transações vinculadas a `sale_amortizations.transaction_id`, preencher `sale_id` e `sale_amortization_id`.
   - **Vínculos de recorrência (`20` registros):** preencher `recurrence_id` e `recurrence_occurrence_date = due_date`.
   - **Cartões de crédito (`16` registros) + `invoice_payments` (`4` registros) + `cashTx` (`4` registros):**
     - Os 16 itens de cartão são gravados com `account_id = NULL`, `credit_card_id`, `invoice_id`, `installment_group_id`, `installment_number = current_installment`, `installment_total = total_installments`.
     - Para os 5 itens pagos (agrupados por `(invoice_id, paid_date_sp, paying_account_id)` → 4 pagamentos), cria-se:
       1. `cashTx` (UUID v5 determinístico): `kind = 'expense'`, `direction = 'out'`, `scope = 'personal'`, `status = 'paid'`, `account_id = paying_account_id`, `credit_card_id = NULL`, `invoice_id = NULL`, `category_id = NULL`, `amount_cents = SUM(itens do grupo)`, `due_date = invoice.due_date`, `paid_date`, `paid_at`, `description = 'Pagamento fatura <Cartão> (<YYYY-MM>)'`;
       2. `invoice_payments` (UUID v5 determinístico): `invoice_id`, `account_id`, `transaction_id = cashTx.id`, `payment_type = (todos os itens da fatura no mesmo lote ? 'full' : 'specific_items')`, `amount_cents`, `paid_date`, `paid_at`;
       3. Atualiza os itens pagos daquele lote com `invoice_payment_id = invoice_payments.id`.
10. **`expense_reservations` (0 registros):**
    - No backup, `0` transações possuem `reserved_account_id`; nenhuma reserva é criada no ETL (o usuário poderá alocar livremente os `R$ 1.377,97` da `bills_pocket` nas contas/faturas de `2027-01` após o cutover).

### 4.2 Estratégia de Dry-Run, Reconciliação Automática e Cutover

1. **Dry-Run em Postgres local (Docker):**
   - Subir o container Postgres limpo, rodar todas as migrations Drizzle (`drizzle/0000..0005`), executar o script ETL contra `/home/alexandrerangel/Backups/canario-legacy/` em modo `--dry-run` e depois em modo commit local.
2. **Relatório Automático de Reconciliação (executado ao final da mesma transação, antes do `COMMIT`):**
   - **Portão 1 — Saldos por conta (`BR-002`):** compara `initial_balance_cents + Σ(in) - Σ(out)` de cada uma das 5 contas contra o saldo esperado do legado. **Aborta com `ROLLBACK` se qualquer conta divergir em `≠ 0` centavos.**
   - **Portão 2 — Transferências (`BR-003`):** valida que todo `transfer_group_id` tem exatamente 2 pernas (`1 out`, `1 in`), mesmo `amount_cents` e contas distintas.
   - **Portão 3 — Faturas e Cartões (`BR-008`):** valida que faturas quitadas (`2026-11`, `2026-12`) têm `remaining_cents = 0` e status `paid`, e faturas futuras (`2027-01` a `2027-05`) têm `status = 'open'` e limite usado exato (`R$ 2.155,78` no cartão principal, `R$ 0,00` no secundário).
   - **Portão 4 — Comercial (`BR-006`/`007`):** valida que `Σ(sales.paid_amount_cents) == Σ(transactions de venda + amortização)` e `0` vendas com `sale_items` divergentes.
   - **Portão 5 — Idempotência (`NFR-MIG-002`):** reexecutar o ETL uma segunda vez sobre o mesmo banco deve resultar em **0 linhas novas** e nos mesmos saldos/totais.
3. **Cutover no Neon (somente após aprovação do dry-run):**
   - Backup/snapshot do Neon (ou verificação de banco vazio/apenas `users`), execução com `--confirm-production`, conferência do relatório de reconciliação (0 centavos de divergência) e validação de fumaça no PWA em produção.

---

## 5. Critérios Objetivos de Aceitação

- [x] **Isolamento estrito:** apenas registros do `user_id` do titular são migrados; 0 registros dos outros 11 usuários entram no banco destino.
- [x] **Zero divergência de saldo (`BR-002`):** relatório automático confirma `diff = 0 centavos` nas 5 contas (`Patrimônio Total = R$ 2.586,28`).
- [x] **Saneamento contábil (`BR-003`):** 7 pares de transferências (`14` pernas) pareados com `transfer_group_id` (0 órfãs), 8 `balance_adjustment` e 32 `yield` fora de entradas/saídas operacionais; totais mensais batem com a tabela da Seção 1.3.
- [x] **Fuso horário `America/Sao_Paulo` (`BR-001`):** 100% das `paid_date` calculadas em `America/Sao_Paulo`, incluindo o lançamento de fronteira mensal `2026-11-01T00:01:14Z → 2026-10-31`.
- [x] **Cartões e faturas (`BR-008`):** `closing_day` e `due_day` aceitam `1..31` com clamp de fim de mês no banco, domínio e UI (preservando `closing_day = 29` no cartão secundário); 8 faturas criadas, 4 `invoice_payments` + 4 `cashTx` criados, 0 itens de cartão com `account_id IS NOT NULL`, faturas pagas com `remaining = 0` e limite utilizado exato (`R$ 2.155,78`).
- [x] **Idempotência comprovada (`NFR-MIG-002`):** executar o ETL 2× seguidas no Postgres local mantém contagem idêntica de linhas em todas as tabelas e 0 centavos de divergência.
- [x] **Testes e CI (`GOV-CI-001`):** teste unitário de clamp `closing_day/due_day` (`29..31` em fevereiro bissexto/não bissexto e meses de 30 dias), teste de integração automatizado do ETL (com fixture sintética cobrindo todos os casos de borda descobertos no backup, sem PII) + 4 portões do CI (`typecheck`, `lint`, `test`, `build`) verdes.
- [x] **Zero vazamento de dados pessoais no Git:** nenhum arquivo do backup nem PII commitado no repositório.

### Decisões Aprovadas pelo Decisor Humano (2026-12-28)

1. **Cartão secundário (`fe692b8b-...`, `closing_day = 29`):** **Aprovado expandir `closing_day` e `due_day` para `1..31`** (migration SQL + clamp automático em meses curtos no domínio e validação na UI), preservando `closing_day = 29` sem truncamento.
2. **Candidatos a `refund` vs. `income`:** **Aprovado manter todas as entradas avulsas como `kind = 'income'`** (`0` reclassificações para `refund`).
3. **Rendimentos históricos (`yield`) em conta `operational` (20 txs / `R$ 7,75`) e `bills_pocket` (2 txs / `R$ 2,96`):** **Aprovado manter todos os 32 registros como `kind = 'yield'`** (preserva o histórico real da época em que a conta principal concentrava as caixinhas, sem inflar receita operacional; `cdi_percent_bps = NULL` nas contas `operational`/`bills_pocket` e `12000` em `emergency_reserve`/`goal_pocket`).
4. **Conta padrão (`default_account_id`) dos 2 cartões:** **Aprovado** vincular ambos à conta operacional principal (`6ca6c66c-...`).
5. **E-mail no Neon (`ALLOWED_USER_EMAIL`):** **Aprovado** utilizar o mesmo e-mail do titular produtivo identificado no backup (resolvido via parâmetro `--target-email`).

---

## 6. Verificação e Fechamento

- **Data de verificação:** `2026-12-28`
- **Branch:** `feat/cr-006-legacy-data-migration-etl`
- **Parecer Independente (`AGT-QA-001`):** **Aprovado** (cutover no Neon ainda não executado — apenas dry-run e validação em PostgreSQL 16 local efêmero).

### 6.1 Commits da Entrega
- `7fa28a4` — `docs(cr): registrar CR-006 aprovado para migração ETL do legado`
- `10f0bf2` — `feat(cr-006): expandir closing_day/due_day para 1..31 e implementar pipeline ETL idempotente com reconciliacao` (`AGT-BE-001`)
- `cac88f2` — `feat(cards): amplia fechamento e vencimento para dias 1 a 31 na UI (CR-006)` (`AGT-FE-001`)
- `bfcc5c0` — `test(e2e): cobre fechamento 29/vencimento 31 em cartões (CR-006) e estabiliza asserção CSS da barra mobile` (`AGT-QA-001`)

### 6.2 Portões do CI (`GOV-CI-001`)
- `python3 scripts/validate-docs.py --strict-approved`: **PASS** (`29` documentos canônicos e `51` arquivos Markdown)
- `npm run typecheck`: **PASS** (`tsc --noEmit`, 0 erros)
- `npm run lint`: **PASS** (`eslint .`, 0 erros/warnings)
- `npm run test:unit`: **PASS** (`19` arquivos, `86` testes, incluindo clamp `29..31` e `migration-transform.test.ts`)
- `npm run test:components`: **PASS** (`21` arquivos, `100` testes, incluindo `CardFormSheet` `1..31` com `axe-core`)
- `npm run test:integration`: **PASS** (`9` arquivos, `42` testes em Postgres 16 com `drizzle/0000..0006`, incluindo `legacy-migration.test.ts` com fixture sintética sem PII)
- `npm run build`: **PASS** (Worker + Client bundles)
- `npm run test:e2e`: **PASS** (`121 passed, 1 skipped, 0 failed` em `iphone-390` e `desktop-1920`, `axe-core` WCAG 2.1 AA + cadastro de cartão com `closingDay = 29` e `dueDay = 31`)

### 6.3 Validação do ETL Real em PostgreSQL 16 Local Efêmero (Sem Cutover no Neon)
- **Teste A (`--dry-run`):** relatório de reconciliação aprovado com `0` violações e `0` centavos de divergência nas 5 contas (`Patrimônio Total = R$ 2.586,28`); `ROLLBACK` confirmado via SQL (`0` linhas persistidas).
- **Teste B (1ª execução com commit local):** isolamento estrito (`1` usuário migrado, `11` descartados), `5` contas com `diff = 0 centavos`, `2` cartões (`fe692b8b...` com `closing_day = 29` preservado; `365e4a86...` com limite usado `R$ 2.155,78`), `8` faturas, `4` `invoice_payments`, `4` `cashTx`, `0` itens de cartão com `account_id IS NOT NULL`, `180` transações totais, fronteira mensal `America/Sao_Paulo` (`92469cc8...` → `2026-10-31`) e totais mensais saneados idênticos à Seção 1.3.
- **Teste C (2ª execução consecutiva — Idempotência `NFR-MIG-002`):** `0` linhas novas nas 15 tabelas verificadas via SQL e `0` centavos de divergência nas 5 contas.
- **Auditoria de Privacidade:** varredura automatizada em `git diff main..HEAD` confirmou `0` vazamentos de e-mails, telefones, nomes de clientes ou arquivos de backup.
