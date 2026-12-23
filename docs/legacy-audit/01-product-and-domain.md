---
doc_id: AUD-001
title: Diagnóstico do Legado — Produto, Funcionalidades e Regras de Domínio
status: approved
normative: false
owner_scope: legacy-audit
depends_on:
  - GOV-002
last_updated: 2026-12-23
---

# Diagnóstico do Legado — Produto, Funcionalidades e Regras de Domínio (`AUD-001`)

> **Aviso Não-Normativo:** Este documento registra exclusivamente fatos observados no repositório legado (`/home/alexandrerangel/Projetos/financeiro-app`), com evidências relativas e classificação epistêmica conforme `GOV-002`. Não constitui especificação nem requisito aprovado do Canário 1.0.

---

## 1. Visão Factual do Produto e Perfis/Permissões

* **`AUD-DOM-001`** `[confirmed]` — **Produto híbrido (Finanças Pessoais + Gestão Comercial para Autônomos/Pequenos Negócios):** O sistema legado ("Canário" / `financeiro-app`) evoluiu de um app de finanças pessoais + barbearia para uma plataforma multi-segmento com 7 segmentos configuráveis (`barbearia`, `beleza_estetica`, `servicos_manutencao`, `saude_consultorio`, `aulas_treinamento`, `comercio_geral`, `outro`), personalização de rótulo de vendas (`sales_label`), ciclo médio de retorno (`default_cycle_days`) e chaveamento `has_business` (modo apenas finanças pessoais vs. finanças + negócio).
  * *Evidência:* `src/types/database.ts` (`BusinessSegment`, `BusinessProfile`), `src/lib/business-presets.ts` (`SEGMENTS_CONFIG`), `supabase/migrations/20261024030000_business_profiles.sql`.

* **`AUD-DOM-002`** `[confirmed]` — **Modelo de usuários 100% single-user por conta (sem organizações, equipes ou RBAC):** Não existem tabelas de organizações/empresas compartilhadas, papéis (`admin`/`colaborador`) ou convites. Todo o isolamento é estritamente 1:1 com `auth.users(id)` via `user_id` e políticas de Row Level Security (`auth.uid() = user_id`), com revogação de acesso da role `anon`.
  * *Evidência:* `supabase/migrations/20261019210000_enforce_rls_isolation.sql`, `supabase/migrations/20261027140000_accounting_fixes_and_inventory.sql` (seção 8).

* **`AUD-DOM-003`** `[confirmed]` — **Autenticação e controle de acesso em produção vs. desenvolvimento:** Em produção, a tela de login oferece exclusivamente OAuth com Google (`signInWithOAuth({ provider: 'google' })`). Em `NODE_ENV === 'development'`, o middleware redireciona automaticamente requisições sem cookie de sessão para `/auth/dev-auto-login`, que provisiona/autentica contas fixas de sandbox (`demo` ou `clean`). O bloqueio de rotas comerciais quando `has_business = false` ocorre apenas na camada de página (`BusinessRequiredView`), não havendo restrição correspondente nas Server Actions nem no RLS.
  * *Evidência:* `src/app/login/page.tsx` (`handleLogin`, `handleDevQuickAccess`), `src/middleware.ts`, `src/lib/actions/dev-sandbox.ts`, `src/app/(app)/vendas/page.tsx`, `src/app/(app)/mensalidades/page.tsx`, `src/components/layout/BusinessRequiredView.tsx`.

* **`AUD-DOM-004`** `[confirmed]` — **Provisionamento inicial de novos usuários:** Um trigger SQL (`on_auth_user_created` -> `handle_new_user_setup`) cria automaticamente uma conta padrão (`Conta Principal`), 10 categorias pessoais padrão e um registro em `business_profiles` com `segment = 'outro'`, `has_business = TRUE` e `onboarding_completed = FALSE`. O fluxo de onboarding (`completeOnboarding`) permite desativar o módulo comercial ou escolher segmento, criando categorias sugeridas e salvando chave Pix.
  * *Evidência:* `supabase/migrations/20261024030000_business_profiles.sql` (`handle_new_user_setup`), `src/lib/actions/business-profile.ts` (`completeOnboarding`).

---

## 2. Inventário Funcional por Área

| ID | Área / Módulo | Rota(s) / Ações | Estado Real | Evidência Principal |
| :--- | :--- | :--- | :--- | :--- |
| **`AUD-DOM-005`** | **Dashboards (Geral e Negócio)** | `/dashboard`, `dashboard.ts` | `confirmed` (operacional, com divergências de cálculo descritas na Seção 4) | `src/app/(app)/dashboard/page.tsx`, `src/lib/actions/dashboard.ts`, `src/components/dashboard/DashboardView.tsx` |
| **`AUD-DOM-006`** | **Contas, Caixinhas, Reserva e Rendimentos** | `/contas`, `accounts.ts` | `confirmed` (CRUD, ajuste de saldo, transferências entre contas, projeção/registro manual de juros/CDI, papéis de conta) | `src/app/(app)/contas/page.tsx`, `src/lib/actions/accounts.ts`, `src/lib/account-yield-utils.ts`, `src/lib/account-reserve-utils.ts` |
| **`AUD-DOM-007`** | **Cartões de Crédito e Faturas** | `/cartoes`, `credit-cards.ts` | `confirmed` (CRUD, cálculo de fechamento/vencimento, limite usado/disponível, pagamento integral ou parcial de fatura/item) | `src/app/(app)/cartoes/page.tsx`, `src/lib/actions/credit-cards.ts`, `src/lib/credit-card-utils.ts` |
| **`AUD-DOM-008`** | **Extrato de Transações** | `/transacoes`, `transactions.ts` | `confirmed` (CRUD, parcelamento no cartão, quitação, reserva em caixinha, filtros e exportação PDF/XLSX/CSV) | `src/app/(app)/transacoes/page.tsx`, `src/lib/actions/transactions.ts`, `src/lib/export-utils.ts` |
| **`AUD-DOM-009`** | **Recorrências (Contas Fixas)** | `/recorrencias`, `recurrences.ts` | `incomplete` (sincronização mensal/anual e adiantamento operam, mas `reserved_account_id` não é persistido nem propagado; edição de `due_day` não atualiza pendentes) | `src/app/(app)/recorrencias/page.tsx`, `src/lib/actions/recurrences.ts`, `src/lib/recurrence-utils.ts` |
| **`AUD-DOM-010`** | **Categorias** | `/categorias`, `categories.ts` | `confirmed` (CRUD com escopo `personal`/`business`, mas recria categoria legada de barbearia em toda leitura) | `src/app/(app)/categorias/page.tsx`, `src/lib/actions/categories.ts` |
| **`AUD-DOM-011`** | **Catálogo de Produtos/Serviços e Estoque** | `/produtos`, `products.ts` | `confirmed` (serviços e produtos físicos, custo de reposição, estoque atual/mínimo, composição de peças por serviço via `service_products`, presets por segmento) | `src/app/(app)/produtos/page.tsx`, `src/lib/actions/products.ts` |
| **`AUD-DOM-012`** | **Atendimentos & Vendas (Comandas)** | `/vendas`, `sales.ts` | `confirmed` (venda à vista e a prazo com entrada opcional, baixa/estorno de estoque, geração de receita via RPC atômica, recibo WhatsApp) | `src/app/(app)/vendas/page.tsx`, `src/lib/actions/sales.ts`, `supabase/migrations/20261027140000_accounting_fixes_and_inventory.sql` |
| **`AUD-DOM-013`** | **Central de Fiados (Contas a Receber)** | `/fiados`, `sales.ts`, `message-settings.ts` | `confirmed` (visão consolidada por cliente, amortização individual ou FIFO consolidada, edição de vencimento, cobrança WhatsApp com Pix) | `src/app/(app)/fiados/page.tsx`, `src/lib/actions/sales.ts`, `src/lib/actions/message-settings.ts` |
| **`AUD-DOM-014`** | **CRM de Clientes e Radar de Retorno** | `/clientes`, `clients.ts`, `client-analytics.ts` | `incomplete` (CRUD, histórico, ciclo ponderado, VIP e WhatsApp operam, porém `getClients` omite `birth_date` e `last_contacted_at` no mapeamento de retorno) | `src/app/(app)/clientes/page.tsx`, `src/lib/actions/clients.ts` (L115-L131), `src/lib/client-analytics.ts` |
| **`AUD-DOM-015`** | **Clube de Assinaturas & Mensalidades** | `/mensalidades`, `subscriptions.ts` | `incomplete` (planos mensais, geração de faturas, baixa e MRR operam, mas cancelamento de fatura não estorna transação se já paga e intervalo é travado em `monthly`) | `src/app/(app)/mensalidades/page.tsx`, `src/lib/actions/subscriptions.ts` |
| **`AUD-DOM-016`** | **Retrospectiva Mensal (Monthly Wrapped)** | Modal no Dashboard, `monthly-wrapped.ts` | `confirmed` (operacional, porém com cálculos divergentes dos dashboards — ver Seção 4) | `src/lib/actions/monthly-wrapped.ts`, `src/lib/monthly-wrapped-utils.ts` |
| **`AUD-DOM-017`** | **Central de Notificações e Cron** | `NotificationBell`, `notifications.ts`, `/api/cron/notifications` | `incomplete` (alertas in-app funcionam sob sessão ativa; e-mail e alerta de retorno de cliente não existem no gerador; cron externo é bloqueado por middleware e RLS) | `src/lib/actions/notifications.ts`, `src/app/api/cron/notifications/route.ts`, `src/middleware.ts` |
| **`AUD-DOM-018`** | **Configurações do Negócio e Mensagens** | Modais (`BusinessSettingsModal`, `MessageSettingsModal`) | `confirmed` (não há rota `/configuracoes`, embora `saveBusinessProfile` execute `revalidatePath('/configuracoes')`) | `src/lib/actions/business-profile.ts` (L149), `src/components/settings/BusinessSettingsModal.tsx` |

---

## 3. Entidades Centrais e Estados de Negócio

* **`AUD-DOM-019`** `[confirmed]` — **`Account` (Contas, Caixinhas e Reserva):** Classificada ortogonalmente por `type` (`checking` | `wallet` | `savings` | `investment`) e por `account_role` (`operational` | `pocket_bills` | `pocket_goal` | `emergency_reserve`), mantendo coluna legada redundante `is_emergency_reserve` + `emergency_target_amount` e configuração de rendimento (`yield_type`: `none` | `cdi_percent` | `monthly_percent`, `yield_rate`).
  * *Evidência:* `src/types/database.ts` (L9-L32), `supabase/migrations/20261212222200_caixinhas_e_separacao.sql`.

* **`AUD-DOM-020`** `[confirmed]` — **`Transaction` (Lançamento Financeiro):** Entidade central do extrato, vinculável a `category_id`, `account_id`, `reserved_account_id` (caixinha onde o valor foi separado), `credit_card_id`, `recurrence_id` e `installment_group_id`. Estados: pendente (`is_paid = false`, `paid_at = null`) ou quitada (`is_paid = true`, `paid_at` preenchido). Escopo: `personal` | `business`.
  * *Evidência:* `src/types/database.ts` (L88-L116), `src/lib/actions/transactions.ts`.

* **`AUD-DOM-021`** `[confirmed]` — **`CreditCard` e Faturas Implícitas:** Não existe tabela de faturas de cartão (`credit_card_invoices`). Uma "fatura" é derivada dinamicamente agrupando `transactions` com `payment_method = 'credit'` e `credit_card_id` por `due_date`. O status da fatura (`Fatura Aberta` | `Fatura Fechada`) é calculado em tempo de execução a partir de `closing_day`, `due_day` e existência de lançamentos pendentes no ciclo anterior.
  * *Evidência:* `src/lib/actions/credit-cards.ts`, `src/lib/credit-card-utils.ts` (`getCardCycleInfo`, `getCardInvoiceStatus`).

* **`AUD-DOM-022`** `[confirmed]` — **`Recurrence` (Conta Fixa):** Gera `transactions` mensais ou anuais (`frequency: 'monthly' | 'yearly'`) quando `active = true`, a partir do mês de criação (`created_at`). Possui `allocation_rules` (JSONB) para sugerir transferências para caixinhas ao receber uma receita fixa.
  * *Evidência:* `src/types/database.ts` (L58-L86), `src/lib/actions/recurrences.ts`, `src/lib/recurrence-utils.ts`.

* **`AUD-DOM-023`** `[confirmed]` — **`Product` e `ServiceProduct` (Catálogo e Composição):** `Product` representa tanto serviços (`type = 'service'`) quanto mercadorias físicas (`type = 'product'`), com `default_price`, `cost_price`, `stock_quantity`, `min_stock` e soft-delete (`active`). Serviços podem vincular peças/insumos físicos via `service_products`, que entram na venda com `is_service_component = true`, preço `0` ao cliente, mas geram baixa de estoque e custo (`unit_cost`).
  * *Evidência:* `src/types/database.ts` (L118-L159), `src/lib/actions/products.ts`, `supabase/migrations/20261027140000_accounting_fixes_and_inventory.sql`.

* **`AUD-DOM-024`** `[confirmed]` — **`Sale`, `SaleItem` e `SaleAmortization` (Vendas e Fiados):** Uma venda possui `payment_method` (`cash` | `debit` | `credit` | `pix` | `transfer` | `on_credit`) e máquina de estados `status`: `paid` | `pending` | `partially_paid`, controlada por `total_amount`, `paid_amount` e `remaining_amount`. Vendas à vista vinculam 1 `transaction_id` de receita; vendas `on_credit` mantêm `sales.transaction_id = null` e registram cada recebimento (entrada inicial ou pagamento posterior) como uma `SaleAmortization` com seu próprio `transaction_id`.
  * *Evidência:* `src/types/database.ts` (L174-L214), `src/lib/actions/sales.ts`, `supabase/migrations/20261027140000_accounting_fixes_and_inventory.sql`.

* **`AUD-DOM-025`** `[confirmed]` — **`Client` (CRM e Ciclo Preditivo):** Armazena dados cadastrais (`name`, `phone`, `cpf`, `birth_date`, `last_contacted_at`, `notes`). O estado de retorno (`new` | `on_track` | `in_window` | `overdue` | `missing`) e o selo `VIP` são calculados em memória sobre o histórico de `sales`: ciclo ponderado dos últimos 4 intervalos (pesos 1..4, ignorando pausas `> 120` dias, limitado entre 5 e 90 dias; exige `>= 2` dias distintos de visita); VIP se `>= 5` atendimentos ou Top 20% em gasto com `>= 2` visitas.
  * *Evidência:* `src/lib/client-analytics.ts` (`computeWeightedCycleDays`, `analyzeClientSales`, `computeVipClientIds`).

* **`AUD-DOM-026`** `[confirmed]` — **`SubscriptionPlan`, `ClientSubscription` e `SubscriptionInvoice`:** Planos recorrentes (`active` soft-delete), assinaturas de clientes (`status`: `active` | `paused` | `canceled`) e faturas mensais (`status`: `pending` | `paid` | `canceled`), com chave única `(subscription_id, period_start)` e geração sob demanda ao abrir telas de assinaturas ou dashboard.
  * *Evidência:* `src/types/database.ts` (L216-L270), `src/lib/actions/subscriptions.ts`.

---

## 4. Regras de Negócio Explícitas, Implícitas e Contraditórias

### 4.1 Contradições Críticas entre Telas, Serviços e Banco

* **`AUD-DOM-027`** `[contradictory]` — **Receita do Negócio calculada por 3 fórmulas conflitantes:**
  1. `getBusinessDashboardData` soma: vendas à vista + amortizações de fiado + mensalidades pagas do clube + receitas manuais `scope = 'business'` não vinculadas (`src/lib/actions/dashboard.ts` L458-L513).
  2. `getGeneralDashboardData` (`serviceRevenue`) soma: vendas à vista + amortizações + mensalidades pagas, **excluindo** receitas manuais do negócio (`src/lib/actions/dashboard.ts` L1228-L1245).
  3. `buildMonthlyWrappedData` soma `currentSales` via `Number(s.paid_amount || s.total_amount || 0)`: quando um fiado está 100% em aberto (`paid_amount === 0`), o operador `||` faz fallback para `total_amount` (contando fiado não recebido como faturamento), enquanto ignora amortizações de vendas de meses anteriores, mensalidades do clube e receitas manuais (`src/lib/monthly-wrapped-utils.ts` L309-L314).

* **`AUD-DOM-028`** `[contradictory]` — **Despesas pagas via Caixinha (`pocket_bills`) somem do Dashboard Geral mas aparecem no Dashboard do Negócio:** Ao quitar uma despesa pendente com `reserved_account_id`, `toggleTransactionPaid` define `account_id = reserved_account_id` (`src/lib/actions/transactions.ts` L429-L430). Porém, `isEmergencyReserveAccount` retorna `true` para **qualquer** papel diferente de `operational` (incluindo `pocket_bills`), fazendo `isIsolatedReserveTransaction` excluir essa despesa real dos totais e gráficos de `getGeneralDashboardData` (`src/lib/account-reserve-utils.ts` L31-L35, L147-L156; `src/lib/actions/dashboard.ts` L1255, L1278). Já `getBusinessDashboardData` não aplica `isIsolatedReserveTransaction` (filtra apenas `[Ajuste de Saldo]`), contabilizando a despesa no painel comercial (`src/lib/actions/dashboard.ts` L402-L410).

* **`AUD-DOM-029`** `[contradictory]` — **Transferências e Ajustes de Saldo incluídos na Retrospectiva Mensal, mas excluídos do Dashboard Geral:** Transferências entre contas são gravadas como **duas transações independentes** (`type: 'expense'` na origem e `type: 'income'` no destino) marcadas apenas por texto `[Transferência]` em `notes`, sem `transfer_group_id` (`src/lib/actions/accounts.ts` L520-L560). O Dashboard Geral exclui `[Transferência]` e `[Ajuste de Saldo]` de receitas/despesas (`src/lib/actions/dashboard.ts` L1254-L1278), mas `buildMonthlyWrappedData` soma todas as transações pagas sem esses filtros (`src/lib/monthly-wrapped-utils.ts` L222-L266), inflando receitas, despesas, maior gasto e distorcendo `savingsRate`.

* **`AUD-DOM-030`** `[contradictory]` — **Seleção da conta padrão ao pagar lançamento de cartão:** Em `credit-cards.ts` (`resolveDefaultOperationalAccountId`), quitar fatura sem informar conta escolhe a primeira conta operacional (`!isEmergencyReserveAccount`). Em `transactions.ts` (`toggleTransactionPaid`, L431-L443), quitar uma transação de cartão individual sem conta escolhe a primeira conta por `created_at` **sem** excluir reserva de emergência ou caixinhas, podendo debitar uma reserva indevidamente.

* **`AUD-DOM-031`** `[contradictory]` — **Propagação de alterações em Recorrências para lançamentos já pagos:** `updateRecurrence` restringe a atualização em cascata apenas a lançamentos pendentes (`is_paid = false`, `src/lib/actions/recurrences.ts` L362-L369), mas não atualiza `due_date` quando `due_day` muda. Em contrapartida, `syncMonthlyRecurrences` executa um `UPDATE` sobrescrevendo `category_id` e `description` em **todas** as transações da recorrência no mês — inclusive já pagas (`src/lib/actions/recurrences.ts` L213-L226).

* **`AUD-DOM-032`** `[contradictory]` — **Fuso horário e corte de datas divergentes entre consultas:** O padrão do app é `America/Sao_Paulo` (`getZonedRangeBoundsIso` / `getZonedParts`). Contudo:
  * `getBusinessDashboardData` filtra `paid_at` na query SQL com datas nuas `YYYY-MM-DD` (interpretadas como `00:00:00Z`), perdendo pagamentos efetuados ao longo do último dia do período (`src/lib/actions/dashboard.ts` L347), enquanto `getGeneralDashboardData` usa `salesQueryStart`/`salesQueryEnd` com offset de fuso (`L1138`).
  * `subscriptions.ts` (`generateInitialInvoice` e `ensureCurrentMonthInvoicesInternal`) usa `new Date()` / `new Date(startDateStr)` sem fuso `America/Sao_Paulo` (`src/lib/actions/subscriptions.ts` L648-L650, L677-L679), sujeito a deslocamento de mês na virada de dia/mês.

* **`AUD-DOM-033`** `[contradictory]` — **Classificação de escopo (`personal` vs `business`) e resquícios hardcoded de Barbearia:** Apesar da migração para multi-segmento com coluna `scope`:
  * `getCategories()` recria automaticamente a categoria `"Insumos & Barbearia"` em toda leitura caso não exista — mesmo para usuários sem negócio (`has_business = false`) ou de outros segmentos (`src/lib/actions/categories.ts` L69-L94).
  * `isBusinessCategory` força `true` para categorias nomeadas `"barbearia"` ou `"insumos & barbearia"` mesmo se `scope === 'personal'` (`src/lib/business-scope-utils.ts` L20-L25).
  * `applyScopeToNotes` injeta a tag textual `[Barbearia]` em `notes` de qualquer negócio, enquanto `isBusinessServiceIncome` procura `[escopo:business]` (`src/lib/business-scope-utils.ts` L3, L53, L108-L117).
  * `buildMonthlyWrappedData` classifica serviço vs. produto por substring (`corte`, `barba`, `serviço`) em vez de consultar o catálogo, e usa emoji `💈` fixo no texto de compartilhamento (`src/lib/monthly-wrapped-utils.ts` L352, L399).

* **`AUD-DOM-034`** `[contradictory]` — **Cálculo de saldo anterior (`get_account_prior_balance`) alterado entre migrations e divergente da isolação:** A migration `20261212222200_caixinhas_e_separacao.sql` restringiu `get_account_prior_balance` apenas a contas `operational`; cinco dias depois, `20261217145500_prior_balance_todas_contas.sql` reverteu para incluir todas as contas (livres, caixinhas e reserva), alinhando-se ao patrimônio consolidado em `getGeneralDashboardData` (`L1268-L1299`).

### 4.2 Regras Explícitas, Implícitas e Fragilidades Operacionais

* **`AUD-DOM-035`** `[confirmed]` — **Regime de Caixa no saldo de contas e exclusão de lançamentos futuros:** O saldo atual de cada conta (`get_account_aggregates` e fallback local) soma `initial_balance` + receitas pagas − despesas pagas cuja data efetiva (`COALESCE(paid_at AT TIME ZONE 'America/Sao_Paulo', due_date, transaction_date)`) seja `<= hoje`. Lançamentos criados com data futura nascem pendentes (`is_paid = false`) por padrão; reajustes manuais de saldo criam uma transação `[Ajuste de Saldo]` na data atual para não alterar o histórico passado.
  * *Evidência:* `supabase/migrations/20261027140000_accounting_fixes_and_inventory.sql` (L352-L400), `src/lib/actions/accounts.ts` (L397-L478), `src/lib/actions/transactions.ts` (L190-L192).

* **`AUD-DOM-036`** `[confirmed]` — **Regras de Cartão de Crédito, Parcelamento e Pagamento Parcial:**
  * Compras parceladas dividem o valor em `N` linhas com `installment_group_id`, alocando eventual diferença de centavos na **1ª parcela** (`src/lib/actions/transactions.ts` L138-L142).
  * Regra de fechamento: compras com `dia > closing_day` vão para o fechamento do mês seguinte; se `due_day < closing_day`, o vencimento avança mais 1 mês (`src/lib/credit-card-utils.ts` L22-L42).
  * Pagamento parcial de fatura/item divide a linha pendente em duas: reduz `amount` da original e cria uma nova linha paga `"... (Parcial)"` com metadado JSON `[ADVANCE_PARTIAL_PAYMENT:{...}]` em `notes`, que permite estornar o valor para a transação-mãe caso a linha parcial seja excluída (`src/lib/actions/credit-cards.ts` L437-L476, `src/lib/actions/transactions.ts` L499-L525).
  * Fragilidades observadas: (a) `setCreditCardInvoicePaid` atualiza todas as transações do mês da fatura, sobrescrevendo `paid_at` e `account_id` de itens já pagos anteriormente (`credit-cards.ts` L325-L331); (b) `getCreditCards` compara `t.due_date === cycle.prevDueDateStr` por igualdade exata (`L128-L135`), o que faz compras antigas sumirem da fatura atual se o usuário alterar `due_day` do cartão; (c) recorrências vinculadas a cartão geram `due_date` pelo `due_day` da recorrência, ignorando `closing_day`/`due_day` do cartão (`recurrences.ts` L169-L182).

* **`AUD-DOM-037`** `[confirmed]` — **Efeito colateral destrutivo em `updateTransaction` sobre `notes`:** Ao atualizar apenas `scope` sem enviar `notes`, o código executa `applyScopeToNotes(undefined, input.scope)`, apagando observações existentes (incluindo tags técnicas como `[Transferência]` ou `[ADVANCE_PARTIAL_PAYMENT:...]`). Inversamente, editar `notes` sem enviar `scope` força `input.scope || 'personal'`, removendo `[Barbearia]`.
  * *Evidência:* `src/lib/actions/transactions.ts` (L317-L337).

* **`AUD-DOM-038`** `[confirmed]` — **Regras de Break-Even (Ponto de Equilíbrio) e Estoque no Negócio:** O alvo mensal de equilíbrio soma `Math.max(totalExpenses, recurringMonthlyFixed) + partsAndProductsCost` (onde `partsAndProductsCost` é o CMV das vendas do mês). Caso o usuário já registre compras de estoque como despesa operacional (`totalExpenses`), há risco de dupla contagem do custo de mercadorias. Além disso, `recurringMonthlyFixed` filtra `r.scope === 'business'` sem usar `isBusinessRecurrence`, ignorando recorrências legadas sem `scope` explícito. Alertas de estoque baixo disparam quando `type = 'product'`, `min_stock > 0` e `stock_quantity <= min_stock`.
  * *Evidência:* `src/lib/actions/dashboard.ts` (L675-L692, L761-L825).

* **`AUD-DOM-039`** `[confirmed]` — **Regras de Rendimento de Contas (CDI / Poupança):** A taxa mensal líquida padrão para 100% do CDI é constante hardcoded em `0.85% a.m.` (`DEFAULT_CDI_NET_MONTHLY_PERCENT`). O sistema apenas **projeta** rendimentos futuros (pro-rata pelos dias restantes do mês atual, integral nos meses futuros, excluindo caixinhas/reservas); o crédito efetivo no saldo depende de lançamento manual (`recordAccountYield`), marcado com `[Rendimento]` e categoria `Investimentos`.
  * *Evidência:* `src/lib/account-yield-utils.ts` (L7, L87-L185), `src/lib/actions/accounts.ts` (L326-L395).

* **`AUD-DOM-040`** `[incomplete]` — **Não-atomicidade em operações financeiras críticas fora de `create_sale_atomic` / `amortize_sale_atomic`:**
  * `paySubscriptionInvoice` cria a transação de receita e depois atualiza `subscription_invoices` em chamadas separadas; falha na segunda etapa deixa receita órfã (`src/lib/actions/subscriptions.ts` L404-L443).
  * `cancelSubscriptionInvoice` marca a fatura como `canceled` sem verificar se já está `paid` e sem estornar a transação vinculada (`src/lib/actions/subscriptions.ts` L608-L625).
  * `deleteSale` e `deleteSaleAmortization` realizam estorno de estoque, exclusão de vendas/amortizações e exclusão de transações em múltiplas chamadas sequenciais não-transacionais (`src/lib/actions/sales.ts` L586-L720).
  * `transferBetweenAccounts` grava duas transações desvinculadas; excluir ou editar uma perna dessincroniza a outra (`src/lib/actions/accounts.ts` L520-L574).

* **`AUD-DOM-041`** `[incomplete]` — **Sistema de Notificações e Cron parcialmente inoperante:**
  * `UserNotificationPreferences` expõe e persiste `email_notifications_enabled` e `notify_client_returns`, mas `syncAndGenerateNotifications` não envia e-mails nem gera alertas de retorno de clientes (`src/lib/actions/notifications.ts` L236-L479).
  * A busca de aniversariantes limita-se a `.limit(100)` clientes (`notifications.ts` L406).
  * A rota `/api/cron/notifications` não está na lista de rotas públicas de `src/middleware.ts` (sendo redirecionada para `/login` sem cookie de sessão), e mesmo quando executada chama `syncAndGenerateNotifications(record.user_id)`, que instancia `createClient()` sujeito a RLS sem sessão autenticada em vez de `createAdminClient()` (`src/app/api/cron/notifications/route.ts` L52-L56, `src/lib/actions/notifications.ts` L237).

---

## 5. Integrações Externas e Pontos em Aberto

### 5.1 Integrações Externas Observadas

* **`AUD-DOM-042`** `[confirmed]` — **Supabase (Auth + PostgreSQL + PostgREST):** Única dependência de backend/persistência, usando `@supabase/ssr` e `@supabase/supabase-js` com Google OAuth em produção e `createAdminClient` (`SUPABASE_SERVICE_ROLE_KEY`) para cron e Dev Sandbox.
  * *Evidência:* `package.json`, `src/lib/supabase/server.ts`, `src/lib/supabase/admin.ts`, `src/app/login/page.tsx`.

* **`AUD-DOM-043`** `[confirmed]` — **Web Push (VAPID) e PWA:** Utiliza a biblioteca `web-push` com service worker (`public/sw.js`) e tabela `push_subscriptions` multi-dispositivo, com limpeza automática de endpoints que retornam HTTP 404/410. **Ponto de atenção:** `src/lib/web-push.ts` (L6-L11) e `src/app/api/cron/notifications/route.ts` (L16) contêm valores de fallback hardcoded no código-fonte para chaves VAPID e segredo de cron.
  * *Evidência:* `src/lib/web-push.ts`, `public/sw.js`, `src/app/api/cron/notifications/route.ts`.

* **`AUD-DOM-044`** `[confirmed]` — **WhatsApp via deep-link (sem API oficial):** Toda a comunicação de cobrança de fiados, recibos de venda, retorno de clientes, aniversários e mensalidades gera links/textos formatados a partir de templates por segmento (`business_message_settings` + `whatsapp-templates.ts`) para abertura manual no WhatsApp do usuário. Não há integração com WhatsApp Business API nem envio automatizado.
  * *Evidência:* `src/lib/whatsapp-templates.ts`, `src/lib/actions/message-settings.ts`.

* **`AUD-DOM-045`** `[confirmed]` — **Exportação local (PDF, Excel e CSV) e validação local de CNPJ:** Geração de relatórios 100% client-side com `jspdf`/`jspdf-autotable` e `xlsx` (SheetJS), incluindo sanitização contra Formula Injection. Validação de CNPJ é puramente matemática local (Módulo 11), sem consulta à Receita Federal/BrasilAPI. Não há integração bancária (Open Finance), emissão fiscal (NFS-e/NFC-e) nem gateway de pagamento (Pix automático/boleto/cartão).
  * *Evidência:* `src/lib/export-utils.ts`, `src/lib/cnpj-utils.ts`, `package.json`.

### 5.2 Pontos em Aberto (Intenção de Negócio Não Determinável Apenas pelo Código)

* **`AUD-DOM-046`** `[probable]` — **Semântica exata de Caixinhas de Contas (`pocket_bills`) no fluxo de despesas:** O código permite vincular despesas pendentes a uma `pocket_bills` e debitá-la ao pagar, mas a mesma conta é classificada como "isolada/reserva" e ocultada do Dashboard Geral. Não está claro no código se a intenção era contabilizar a despesa no momento da transferência para a caixinha ou no momento do pagamento efetivo da conta.
  * *Evidência:* `src/lib/actions/transactions.ts` (L429-L430), `src/lib/account-reserve-utils.ts` (L31-L35, L147-L156).

* **`AUD-DOM-047`** `[probable]` — **Relação entre estoque/CMV e despesas operacionais no Break-Even:** Não há vínculo formal entre compras de reposição de estoque (lançadas como despesas em `transactions`) e a entrada de `stock_quantity` em `products`. Por isso, não é determinável pelo código se o usuário lança compras de insumos como despesa e também preenche `cost_price`, o que geraria dupla contagem no ponto de equilíbrio.
  * *Evidência:* `src/lib/actions/dashboard.ts` (L675-L692, L773-L775), `src/lib/actions/products.ts`.

* **`AUD-DOM-048`** `[probable]` — **Intenção de negócio sobre notificações por e-mail e alertas de retorno:** As flags `email_notifications_enabled` e `notify_client_returns` existem no banco e na interface de preferências, mas não há provedor de e-mail (SMTP/Resend/etc.) nem lógica correspondente no motor de notificações, indicando funcionalidade planejada e abandonada ou inacabada.
  * *Evidência:* `src/lib/actions/notifications.ts` (L20, L24, L236-L479), `package.json`.

* **`AUD-DOM-049`** `[probable]` — **Regras de negócio para exclusão/edição de vendas já amortizadas ou vinculadas a clientes:** Não existe fluxo de edição de itens/valores de uma venda após criada (`sales.ts` só permite editar `due_date` e `notes` de fiados via `updateSaleDebt`, ou excluir a venda inteira). Não está claro se isso é uma restrição intencional de auditoria ou lacuna funcional.
  * *Evidência:* `src/lib/actions/sales.ts` (L876-L903).
