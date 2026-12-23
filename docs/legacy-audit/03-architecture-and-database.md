---
doc_id: AUD-003
title: Diagnóstico do Legado — Arquitetura, Banco de Dados e Desempenho
status: approved
normative: false
owner_scope: legacy-audit
depends_on:
  - GOV-002
last_updated: 2026-12-23
---

# Diagnóstico do Legado — Arquitetura, Banco de Dados e Desempenho (`AUD-003`)

> **Aviso de quarentena (`GOV-002`):** Este relatório tem caráter estritamente diagnóstico e informativo (`normative: false`). Ele registra fatos observados no repositório legado (`/home/alexandrerangel/Projetos/financeiro-app`) e **não** constitui especificação nem decisão arquitetural para o Canário 1.0.

---

## Resumo Executivo Técnico

A inspeção somente-leitura do sistema legado (~51.048 linhas de TypeScript/TSX distribuídas em `src/` e 28 migrations SQL em `supabase/migrations/`) identificou causas-raiz concretas e mensuráveis para os dois sintomas crônicos relatados: **lentidão generalizada** e **regressões frequentes ao evoluir funcionalidades**.

1. **Lentidão ponta a ponta (Código ↔ Banco):** O carregamento do `/dashboard` bloqueia o SSR inteiro aguardando 9 Server Actions em paralelo que disparam mais de 30 consultas SQL simultâneas, re-buscando as mesmas tabelas (`transactions`, `sales`, `sale_amortizations`, `subscription_invoices`, `accounts`) de 3 a 5 vezes na mesma requisição — inclusive varrendo todo o histórico de transações anteriores do usuário via `fetchAllPages` em memória Node.js, ignorando a RPC `get_account_prior_balance` existente no banco. Somam-se a isso: escritas no banco durante operações de leitura (`syncMonthlyRecurrences` com N+1 `UPDATE`s, `ensureCurrentMonthInvoicesInternal`, `getCategories`, `getProducts`), `NotificationBell` disparando ~11 queries sequenciais a cada montagem, políticas RLS usando `auth.uid()` direto (e subquery `EXISTS` linha a linha em `sale_items`), e expressões não-indexáveis (não-SARGable) em `get_account_aggregates` e cláusulas `OR` sobre `paid_at`.
2. **Acoplamento, duplicação e regressões:** Componentes monolíticos de 800 a 1.501 linhas com duplicação estrutural entre fluxos Desktop e Mobile (`NewSaleModal` vs. `MobileNewSaleDrawer`, `BusinessDashboardDesktop` vs. `BusinessDashboardMobile`, `CategoryEvolutionModal` vs. `CategoryEvolutionMobileView`), além de dezenas de fallbacks de compatibilidade para colunas antigas espalhados pelas Server Actions.
3. **Confiabilidade e integridade:** Operações financeiras multi-etapa sem transação atômica (`payCreditCardInvoiceAmount`, `paySubscriptionInvoice`, `updateProduct`, fallbacks de `sales.ts`), cron de notificações estruturalmente quebrado por incompatibilidade com RLS, segredo de fallback hardcoded em `/api/cron/notifications/route.ts` e cobertura de testes automatizados restrita a utilitários puros (zero testes de integração de Server Actions, UI, RLS ou E2E).

---

## 1. Stack Real e Estrutura Arquitetural

### 1.1 Inventário de Stack e Configurações

* **`AUD-TEC-001` — Stack principal e versões em uso** (`confirmed`)
  * **Evidência:** `package.json`, `next.config.ts`, `tsconfig.json`, `vitest.config.mts`.
  * **Fato observado:** Monólito full-stack baseado em **Next.js `16.4.2`** (App Router com `cacheComponents: true` e `partialPrefetching: true` em `next.config.ts:32-33`), **React `19.3.0`**, **TypeScript `5`** (`strict: true`), **Tailwind CSS `4`** com `@tailwindcss/turbopack`, **Supabase** (`@supabase/supabase-js ^2.118.0` e `@supabase/ssr ^0.12.7`) como BaaS/PostgreSQL/Auth, **Vitest `5.0.5`** para testes, além de `lucide-react`, `sonner`, `web-push`, `jspdf`/`jspdf-autotable` e `xlsx`.

* **`AUD-TEC-002` — Padrão real de camadas e ausência de camada de serviço/repositório** (`confirmed`)
  * **Evidência:** `src/app/(app)/*`, `src/lib/actions/*.ts`, `src/components/**/*`, `src/lib/supabase/client.ts`.
  * **Fato observado:** A comunicação com o banco é centralizada em **Server Components** (`src/app/(app)/*/page.tsx`) e **16 arquivos de Server Actions** (`src/lib/actions/*.ts`). O cliente Supabase de navegador (`src/lib/supabase/client.ts`) é importado em apenas 5 arquivos ligados a autenticação/logout (`login/page.tsx`, `AppHeader.tsx`, `AppSidebar.tsx`, `MobileMoreView.tsx`, `DevAccountSwitcher.tsx`). Contudo, **não há separação entre camada de acesso a dados, regras de domínio e orquestração HTTP/cache**: cada Server Action mistura validação, queries PostgREST, lógica contábil, fallbacks de schema, mutações colaterais e múltiplos `revalidatePath()`.

* **`AUD-TEC-003` — Acoplamento severo em componentes e Server Actions monolíticos** (`confirmed`)
  * **Evidência:** Contagem real em `src/` (51.048 linhas totais sem testes): `src/components/dashboard/mobile/MobileSummaryView.tsx` (1.501 linhas), `src/lib/actions/dashboard.ts` (1.462 linhas), `src/components/sales/NewSaleModal.tsx` (1.064 linhas), `src/components/transactions/TransactionsView.tsx` (1.035 linhas), `src/components/layout/MobileNewSaleDrawer.tsx` (1.027 linhas), `src/components/clients/ClientsList.tsx` (974 linhas), `src/components/dashboard/desktop/BusinessDashboardDesktop.tsx` (958 linhas), `src/components/dashboard/DashboardView.tsx` (922 linhas), `src/lib/actions/sales.ts` (903 linhas).
  * **Fato observado:** Arquivos de UI concentram estado local, regras de negócio, formatação, chamadas de Server Actions, gestão manual de cache (`useRef<Map>` em `DashboardView.tsx:190`) e renderização complexa em um único módulo, elevando o risco de efeitos colaterais em qualquer manutenção.

* **`AUD-TEC-004` — Duplicação paralela de fluxos Desktop vs. Mobile como vetor de regressões** (`confirmed`)
  * **Evidência:** `src/components/sales/NewSaleModal.tsx` (1.064 linhas) vs. `src/components/layout/MobileNewSaleDrawer.tsx` (1.027 linhas); `src/components/dashboard/desktop/BusinessDashboardDesktop.tsx` (958 linhas) vs. `src/components/dashboard/mobile/BusinessDashboardMobile.tsx`; `src/components/dashboard/CategoryEvolutionModal.tsx` (867 linhas) vs. `src/components/dashboard/mobile/CategoryEvolutionMobileView.tsx` (649 linhas); `src/components/dashboard/desktop/GeneralDashboardDesktop.tsx` (665 linhas) vs. `src/components/dashboard/mobile/GeneralDashboardMobile.tsx`.
  * **Fato observado:** Funcionalidades críticas possuem duas implementações independentes (Desktop e Mobile) que replicam cálculos, validações e chamadas de ação. Alterações em uma variante não se propagam automaticamente para a outra.

* **`AUD-TEC-005` — Cache global em módulo de cliente sem isolamento por usuário e sem deduplicação in-flight** (`confirmed`)
  * **Evidência:** `src/lib/client-cache.ts:18-102`.
  * **Fato observado:** `cachedAccounts`, `cachedCards`, `cachedCategories`, `cachedProducts` e `cachedClients` são armazenados em variáveis `let` de escopo de módulo com TTL fixo de 3 minutos. Não há chaveamento por `user_id` (risco de vazamento visual entre sessões caso `invalidateClientCache()` seja esquecido em logout/troca de conta) nem deduplicação de chamadas concorrentes (*in-flight promises*).

* **`AUD-TEC-006` — Middleware executando `auth.getUser()` remoto em todas as requisições autenticadas** (`confirmed`)
  * **Evidência:** `src/middleware.ts:75-132`, `src/lib/supabase/server.ts:35-47`.
  * **Fato observado:** Toda requisição que contém cookie `sb-*` (navegações, prefetches, Server Actions) executa `await supabase.auth.getUser()` contra o Supabase Auth no middleware e aplica `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`. Em seguida, na mesma requisição, Server Components e Server Actions executam novamente `getAuthenticatedUser()` (ou `supabase.auth.getUser()` direto em ações que não usam o helper `React.cache`, como `accounts.ts:164,242,332,399`, `credit-cards.ts:171,208,234,254,297,359`, `transactions.ts:108,242,387`, `sales.ts:58,104,397`, `clients.ts:36,144,176,213,236,262` e `products.ts:33,68,140,223`).

* **`AUD-TEC-007` — Proliferação de fallbacks defensivos para colunas antigas ("schema-tolerant code")** (`confirmed`)
  * **Evidência:** `src/lib/actions/accounts.ts:41-49,196-215,285-306,383-386,465-468,563-570`; `src/lib/actions/transactions.ts:177-184,223-229,352-373,419-427`; `src/lib/actions/recurrences.ts:122-134,196-205,262-274,321-342`; `src/lib/actions/products.ts:85-98,174-182,255-262`; `src/lib/actions/sales.ts:180-195,216-393,445-450`.
  * **Fato observado:** Grande parte das queries e mutações intercepta erros por substring (`error.message?.includes('scope')`, `includes('account_role')`, `includes('reserved_account_id')`) para re-executar uma segunda ou terceira query sem as colunas novas. Além de mascarar erros reais de banco, dobra o número de roundtrips em caso de falha e mantém centenas de linhas de código morto/legado (ex.: `createSaleLegacy` com 177 linhas).

---

## 2. Modelagem de Dados, Integridade e *Schema Drift*

### 2.1 Inventário de Tabelas, RPCs e Políticas RLS

O banco PostgreSQL (Supabase) é composto por **19 tabelas** no schema `public` criadas ao longo de **28 migrations** (`supabase/migrations/20261018000000` até `20261217145500`):
* **Núcleo financeiro:** `accounts`, `credit_cards`, `categories`, `recurrences`, `transactions`.
* **Comercial / CRM / Estoque:** `products`, `service_products`, `sales`, `sale_items`, `sale_amortizations`, `clients`.
* **Assinaturas / Clube:** `subscription_plans`, `client_subscriptions`, `subscription_invoices`.
* **Perfil, Mensageria e Notificações:** `business_profiles`, `business_message_settings`, `notifications`, `user_notification_preferences`, `push_subscriptions`.
* **RPCs ativas:** `create_sale_atomic`, `amortize_sale_atomic`, `amortize_client_debt_atomic`, `get_account_aggregates`, `get_account_prior_balance`. (As RPCs inseguras de sandbox `provision_dev_user` e `confirm_dev_user` foram removidas em `20261026180000_remove_dev_sandbox_public_rpcs.sql`.)

### 2.2 Achados de Modelagem, Integridade e *Schema Drift*

* **`AUD-DB-001` — *Schema Drift* confirmado: `recurrences.reserved_account_id` tipado no código, inexistente nas migrations** (`confirmed`)
  * **Evidência:** `src/types/database.ts:72,84` vs. `supabase/migrations/20261212222200_caixinhas_e_separacao.sql:27-36`.
  * **Fato observado:** A interface `Recurrence` em `src/types/database.ts` declara `reserved_account_id?: string | null` e `reserved_account?: Account | null`, porém a migration `20261212222200_caixinhas_e_separacao.sql` adicionou `reserved_account_id` apenas em `public.transactions` (e `allocation_rules` em `public.recurrences`). Nenhuma migration cria `reserved_account_id` em `public.recurrences`.

* **`AUD-DB-002` — *Schema Drift* / código morto de banco: RPC `get_account_prior_balance` mantida em 5 migrations mas nunca invocada** (`confirmed`)
  * **Evidência:** `supabase/migrations/20261020150000_atomic_sales_and_indexes.sql:163-184`, `20261027140000:402-424`, `20261202005000:11-41`, `20261212222200:39-71`, `20261217145500_prior_balance_todas_contas.sql:1-30` vs. `src/lib/actions/dashboard.ts:1172-1200,1288-1299` (busca em todo `src/` retorna 0 referências à RPC).
  * **Fato observado:** A função SQL `get_account_prior_balance(p_before DATE)` foi evoluída cinco vezes até dezembro/2026 com o objetivo explícito de evitar trafegar todo o histórico de transações para o servidor. No entanto, `getGeneralDashboardData` não a chama e, em vez disso, executa `fetchAllPages` em `transactions` para somar todo o histórico anterior em memória JavaScript.

* **`AUD-DB-003` — Contradição de tipagem e preenchimento em `transactions.scope` e uso de tags textuais em `notes`** (`contradictory`)
  * **Evidência:** `supabase/migrations/20261019213000_business_expenses_scope.sql:14-16`, `src/lib/actions/accounts.ts:358,458,518`, `src/lib/actions/transactions.ts:144,194,327,331`, `src/lib/actions/credit-cards.ts:452,535`, `supabase/migrations/20261027140000_accounting_fixes_and_inventory.sql:376-380`.
  * **Fato observado:** Regras estruturais de domínio (escopo negócio/pessoal, rendimento `[Rendimento]`, ajuste de saldo `[Ajuste de Saldo]`, transferência entre contas `[Transferência]`, adiantamento parcial `[ADVANCE_PARTIAL_PAYMENT:{...}]`) são codificadas como substrings e JSON embutido dentro da coluna livre `transactions.notes` e/ou prefixos de `description` (`Atendimento:`, `Rendimento:`, `Juros:`), em paralelo às colunas estruturadas (`scope`, `type`). Isso torna consultas SQL dependentes de `LIKE '%...%'` e torna a contabilidade frágil caso o usuário edite texto livre.

* **`AUD-DB-004` — Inconsistência de hardening RLS (`FORCE ROW LEVEL SECURITY`) e triggers de `updated_at`** (`confirmed`)
  * **Evidência:** `supabase/migrations/20261019210000_enforce_rls_isolation.sql:8-33`, `20261024030000_business_profiles.sql:29-30` vs. `20261023180000`, `20261023190000`, `20261024000000`, `20261024010000`, `20261027140000`, `20261103000000`.
  * **Fato observado:** As 9 tabelas originais + `business_profiles` possuem `FORCE ROW LEVEL SECURITY`; as 9 tabelas criadas posteriormente (`sale_amortizations`, `business_message_settings`, `notifications`, `user_notification_preferences`, `subscription_plans`, `client_subscriptions`, `subscription_invoices`, `service_products`, `push_subscriptions`) têm `ENABLE ROW LEVEL SECURITY` sem `FORCE`. Além disso, `sale_amortizations` (`20261023180000:55-59`) e `service_products` (`20261027140000:28-32`) criaram policies sem cláusula `TO authenticated`. Por fim, 7 tabelas com coluna `updated_at` (`business_message_settings`, `user_notification_preferences`, `subscription_plans`, `client_subscriptions`, `subscription_invoices`, `push_subscriptions`) não possuem trigger `tr_*_updated_at`, dependendo de preenchimento manual no código.

* **`AUD-DB-005` — Função `SECURITY DEFINER` sem `SET search_path` explícito** (`confirmed`)
  * **Evidência:** `supabase/migrations/20261024030000_business_profiles.sql:93-139` (`public.handle_new_user_setup`).
  * **Fato observado:** O trigger `handle_new_user_setup()` é definido como `SECURITY DEFINER` sem `SET search_path = public` (ao contrário das RPCs mais recentes), o que é uma vulnerabilidade clássica de segurança em PostgreSQL.

* **`AUD-DB-006` — Ausência de integridade referencial para estorno/exclusão de vendas e duplicidade semântica em `accounts`** (`confirmed`)
  * **Evidência:** `supabase/migrations/20261018180000:27`, `20261023180000:36-37`, `20261202005000:3`, `20261212222200:4-21`.
  * **Fato observado:** Em `sales`, `transaction_id` usa `ON DELETE CASCADE` (excluir a transação deleta a venda inteira silenciosamente), enquanto em `sale_amortizations` e `subscription_invoices`, `transaction_id` usa `ON DELETE SET NULL` (excluir a transação deixa a amortização/fatura marcada como paga sem receita correspondente). Já em `accounts`, coexistem dois atributos sobrepostos (`is_emergency_reserve BOOLEAN` e `account_role TEXT`), mantidos sincronizados apenas na aplicação.

---

## 3. Diagnóstico Ponta a Ponta da Lentidão (Código ↔ Banco)

### 3.1 Cascatas Sequenciais (*Waterfalls*), Consultas N+1 e Redundância Massiva

* **`AUD-DB-007` — Explosão de >30 queries SQL e leitura 3x–5x duplicada no carregamento de `/dashboard`** (`confirmed`)
  * **Evidência:** `src/app/(app)/dashboard/page.tsx:39-63`, `src/lib/actions/dashboard.ts:279-383,1124-1206`, `src/components/dashboard/DashboardView.tsx:216-237`.
  * **Fato observado:** Sem `Suspense` ou streaming, `DashboardPage` bloqueia todo o SSR aguardando 9 Server Actions simultâneas (além de 2 `syncMonthlyRecurrences` fire-and-forget que competem por locks com `getTransactions`):
    1. `getBusinessDashboardData()` executa **10 queries** (4 `fetchAllPages` de 12–13 meses de `sales+sale_items`, `sale_amortizations`, `subscription_invoices`, `transactions+joins`, todos os `clients` com **todas as `sales` históricas sem filtro de data**, `pendingSales`, `recurrences`, `products`, `business_profiles`, mais `getClubMonthlyOverview()` que adiciona outras **4 queries** incluindo `UPSERT` em `subscription_invoices`) — **mesmo quando o usuário está no modo Pessoal ou não tem negócio ativo**.
    2. `getGeneralDashboardData()` executa **6 queries** (5 `fetchAllPages` re-buscando `transactions`, `sales`, `sale_amortizations`, `subscription_invoices` do mesmo ano **novamente**, mais `priorTxData` com **todo o histórico de transações pagas anteriores ao ano**, mais `accounts`).
    3. `getTransactions(currentMonth)` e `getTransactions(nextMonth)` re-buscam `transactions` pela 3ª e 4ª vez e ainda disparam `syncMonthlyRecurrences`.
    4. `getUpcomingAndOverdueBills(0)` e `getPendingIncomeReceipts()` consultam `transactions` pela 5ª e 6ª vez.
    5. `getAccounts()` e `getCreditCards()` consultam `accounts`, `credit_cards` e `transactions` novamente.
    6. Ao trocar de mês ou executar mutações, `DashboardView.refreshData()` (`DashboardView.tsx:224-237`) re-dispara 7 dessas Server Actions de uma só vez.

* **`AUD-DB-008` — N+1 de `UPDATE`s dentro de operação de leitura em `syncMonthlyRecurrences`** (`confirmed`)
  * **Evidência:** `src/lib/actions/recurrences.ts:98-229` (especialmente linhas 212-226) e `src/lib/actions/transactions.ts:55-57`.
  * **Fato observado:** Toda chamada a `getTransactions(month, year)` para mês atual/futuro executa `await syncMonthlyRecurrences(month, year)` **sequencialmente (waterfall)** antes de buscar as transações. Quando o `syncCache` em memória do processo Node (TTL 5 min — volátil em ambientes serverless) não está preenchido, a função executa `SELECT recurrences` -> `SELECT transactions` -> `UPSERT transactions` -> **`Promise.all(eligible.map(... update transactions ...))`**, disparando **N comandos `UPDATE` (um por recorrência ativa)** mesmo que nenhuma recorrência tenha sido editada.

* **`AUD-DB-009` — Waterfall de ~11 queries sequenciais em `NotificationBell` a cada montagem no cliente** (`confirmed`)
  * **Evidência:** `src/components/notifications/NotificationBell.tsx:65-82` e `src/lib/actions/notifications.ts:236-450`.
  * **Fato observado:** Ao montar o sino de notificações no header, um `useEffect` chama `syncAndGenerateNotifications().then(() => getUnreadNotificationsCount())` sem throttle ou cache de sessão. Internamente, `syncAndGenerateNotifications` executa em sequência (loops `for ... of` com `await`): `getNotificationPreferences` -> `overdueBills` -> **3 queries sequenciais** de `transactions` (para `daysBeforeList = [0, 1, 3]`) -> `overdueDebts` -> **3 queries sequenciais** de `sales` -> `clients` (100 linhas para filtrar aniversário em JS) -> `SELECT notifications` -> `UPSERT notifications` -> `getUnreadNotificationsCount`.

* **`AUD-DB-010` — Carga integral sem paginação de histórico completo em `/vendas`, `/clientes` e `/mensalidades`** (`confirmed`)
  * **Evidência:** `src/app/(app)/vendas/page.tsx:40-45`, `src/lib/actions/sales.ts:56-100`, `src/lib/actions/clients.ts:34-140`, `src/app/(app)/mensalidades/page.tsx:29-35`, `src/lib/actions/subscriptions.ts:114-167,232`.
  * **Fato observado:**
    * Em `/vendas`, `getSales()` é chamada **sem filtro de mês/ano**, disparando `fetchAllPages` com `SELECT *` em 5 tabelas (`sales`, `sale_items`, `accounts`, `clients`, `sale_amortizations`) para **toda a história** do usuário; em paralelo, `getClients()` busca **todos os clientes com todas as suas vendas, itens e amortizações históricas novamente**, duplicando integralmente o payload.
    * Em `/mensalidades`, `MensalidadesPage` chama `getClients()` completo apenas para popular um seletor de clientes (embora já exista `getSimpleClients()`), e `getClientSubscriptions()` faz `SELECT *` em `subscription_invoices` com `.in('subscription_id', subIds)` trazendo **todas as faturas históricas** de todas as assinaturas só para pegar a mais recente em memória JS. Além disso, `saveClientSubscription()` (`subscriptions.ts:232`) re-chama `getClientSubscriptions()` inteiro apenas para retornar 1 registro.
    * `getCreditCardTransactions()` (`credit-cards.ts:252-286`) e `updateAccountBalance()` (`accounts.ts:416-421`) não usam paginação nem `fetchAllPages`, ficando sujeitas ao **corte silencioso de 1.000 linhas do PostgREST** — no caso de `updateAccountBalance()`, se uma conta ultrapassar 1.000 lançamentos pagos, o saldo calculado será incorreto e o ajuste de saldo corromperá o saldo real.

### 3.2 Políticas RLS Custosas e Índices Ausentes / Não Utilizados

* **`AUD-DB-011` — RLS com subquery `EXISTS` linha a linha em `sale_items` e `auth.uid()` sem initPlan caching em todas as tabelas** (`confirmed`)
  * **Evidência:** `supabase/migrations/20261019210000_enforce_rls_isolation.sql:88-169`, `20261023180000:55-59`, `20261023190000:24-50`, `20261024000000:33-106`, `20261024010000:23-115`, `20261024030000:33-59`, `20261027140000:28-32`, `20261103000000:29-55`.
  * **Fato observado:**
    1. A tabela `sale_items` não possui coluna `user_id`; sua policy `strict_isolation_sale_items` avalia `EXISTS (SELECT 1 FROM public.sales s WHERE s.id = public.sale_items.sale_id AND s.user_id = auth.uid())` para **cada linha** retornada ou modificada. Como `getBusinessDashboardData`, `getSales` e `getClients` fazem joins embutidos `items:sale_items(*)` sobre centenas/milhares de vendas, essa subquery é executada milhares de vezes por tela.
    2. Todas as 19 tabelas usam `auth.uid() = user_id` diretamente em vez de `(select auth.uid()) = user_id`, impedindo que o planejador do PostgreSQL avalie `auth.uid()` uma única vez via `InitPlan` por consulta.

* **`AUD-DB-012` — Expressões não-SARGable e filtros `OR` sobre colunas sem índice em `transactions`, `subscription_invoices` e `clients`** (`confirmed`)
  * **Evidência:** `supabase/migrations/20261027140000_accounting_fixes_and_inventory.sql:352-400`, `20261217145500_prior_balance_todas_contas.sql:1-30`, `src/lib/actions/dashboard.ts:331-333,346-348,1137-1139,1185-1187`, `src/lib/actions/transactions.ts:84-86`, `src/lib/actions/clients.ts:78`.
  * **Fato observado:**
    1. As RPCs `get_account_aggregates` e `get_account_prior_balance` filtram por `COALESCE((t.paid_at AT TIME ZONE 'America/Sao_Paulo')::date, t.due_date, t.transaction_date) <= ...` (além de `to_char(p.effective_date, 'YYYY-MM')` e `LIKE '%[Rendimento]%'`), o que impede uso de índice de data e força varredura completa das transações do usuário.
    2. As queries principais de `transactions` (`getTransactions`, `getBusinessDashboardData`, `getGeneralDashboardData`, `getYearlyCategoryEvolution`) usam `.or('and(is_paid.eq.true,paid_at.gte...,paid_at.lte...),and(is_paid.eq.true,paid_at.is.null,due_date...),...')`, porém **não existe índice em `transactions(user_id, paid_at)` nem índice parcial `WHERE is_paid = TRUE`** (há apenas `idx_transactions_pending_due WHERE is_paid = FALSE`).
    3. Em `subscription_invoices`, queries filtram por `(user_id, status = 'paid', paid_at)` e `(user_id, period_start)`, porém só há índice em `(user_id, status, due_date)` e `(subscription_id, period_start)`.
    4. Em `clients.ts:78`, a busca usa `.or('name.ilike.%term%,phone.ilike.%term%,cpf.ilike.%term%')` com wildcard inicial `%`, inviabilizando o índice B-tree `idx_clients_name` (sem `pg_trgm`).

* **`AUD-DB-013` — Índices ausentes em chaves estrangeiras e filtros frequentes vs. índices redundantes** (`confirmed`)
  * **Evidência:** Comparação das 28 migrations em `supabase/migrations/*.sql` com queries em `src/lib/actions/*.ts`.
  * **Fato observado:**
    * **Índices ausentes:** `transactions(user_id, paid_at)` e `transactions(user_id, account_id, is_paid)` (saldo/fluxo de caixa); `transactions(user_id, payment_method, credit_card_id) WHERE is_paid = FALSE` (`getCreditCards`); `sales(transaction_id)` e `sales(user_id, payment_method, status, due_date)` (`notifications.ts:330-366`); `sale_amortizations(transaction_id)` e `sale_amortizations(account_id)`; `sale_items(product_id)` e `sale_items(parent_service_id)`; `service_products(product_id)`; `subscription_invoices(user_id, period_start)`, `subscription_invoices(transaction_id)` e `subscription_invoices(account_id)`; `recurrences(user_id, active)` (`syncMonthlyRecurrences` e `dashboard.ts:368-372`).
    * **Índices redundantes:** `idx_push_subscriptions_endpoint` duplica a constraint `UNIQUE` já existente em `push_subscriptions.endpoint` (`20261103000000:9,21-22`); índices simples `idx_*_user_id` em `sales`, `transactions`, `clients`, `categories`, `accounts` são prefixos redundantes de índices compostos já liderados por `user_id`; `idx_sales_client_id` coexiste com `idx_sales_user_client`.

### 3.3 Agregações Pesadas em Tempo Real no Servidor/Cliente

* **`AUD-DB-014` — Toda a inteligência analítica e contábil é recalculada linha a linha em memória Node.js** (`confirmed`)
  * **Evidência:** `src/lib/actions/dashboard.ts:395-1077,1227-1421`, `src/lib/actions/clients.ts:96-140`, `src/lib/actions/monthly-wrapped.ts:8-51`.
  * **Fato observado:** Em vez de agregações SQL (`GROUP BY`, views ou RPCs dedicadas), o backend baixa milhares de linhas brutas via `fetchAllPages` e executa dezenas de loops de agregação em memória JavaScript a cada requisição: séries anuais/mensais/semanais/diárias, deduplicação heurística por `Set` de `transaction_id` e string `data:valor`, custo de peças, break-even, ranking de produtos/clientes, cálculo de radar de retorno (`analyzeClientSales` sobre todo o histórico de todos os clientes) e saldo acumulado diário (`cumulativeBalanceAtDate` em `dashboard.ts:1302-1312` re-varre `sortedDeltaDates` do início para cada ponto do gráfico, complexidade $O(D \times P)$).

---

## 4. Confiabilidade, Consistência Transacional, Segurança e Qualidade

* **`AUD-TEC-008` — Operações financeiras multi-etapa sem transação atômica (risco de corrupção de saldos e estados)** (`confirmed`)
  * **Evidência:** `src/lib/actions/credit-cards.ts:437-563` (`payCreditCardInvoiceAmount`); `src/lib/actions/subscriptions.ts:404-443` (`paySubscriptionInvoice`); `src/lib/actions/products.ts:267-285` (`updateProduct`); `src/lib/actions/sales.ts:216-393,445-450` (fallbacks sem RPC).
  * **Fato observado:**
    * `payCreditCardInvoiceAmount` reduz `amount` do lançamento original via `UPDATE` e depois cria o lançamento pago via `INSERT` (ou executa um loop de múltiplos `UPDATE`s + `INSERT`). Uma falha parcial deixa o valor da fatura reduzido sem o lançamento pago correspondente, corrompendo limite e saldo.
    * `paySubscriptionInvoice` insere a receita em `transactions` e, em chamada separada sem rollback, atualiza `subscription_invoices` para `paid`. Se o segundo comando falhar, a receita fica órfã e a fatura continua aberta para pagamento duplicado.
    * `updateProduct` executa `DELETE` em `service_products` seguido de `INSERT` sem transação; erro na inserção apaga a receita/insumos do serviço.

* **`AUD-TEC-009` — Efeitos colaterais de escrita durante operações de leitura (GET / render SSR)** (`confirmed`)
  * **Evidência:** `src/lib/actions/transactions.ts:55-57` -> `recurrences.ts:192-226`; `src/lib/actions/subscriptions.ts:121,528` -> `ensureCurrentMonthInvoicesInternal`; `src/lib/actions/categories.ts:45-94`; `src/lib/actions/products.ts:112-127`; `src/app/(app)/dashboard/page.tsx:39-40`.
  * **Fato observado:** Ações de leitura executam `INSERT`, `UPSERT` e `UPDATE` no banco durante a renderização de páginas. Além de degradar latência e causar *race conditions* (ex.: `DashboardPage` dispara `syncMonthlyRecurrences` em paralelo com `getTransactions`, que chama `syncMonthlyRecurrences` novamente para os mesmos meses), `getCategories()` recria automaticamente `"Insumos & Barbearia"` (sem `scope`) sempre que não a encontra, mesmo em contas que não são barbearia ou cujo usuário a excluiu deliberadamente.

* **`AUD-TEC-010` — Cron de notificações estruturalmente quebrado por RLS e segredo de fallback hardcoded** (`confirmed`)
  * **Evidência:** `src/app/api/cron/notifications/route.ts:16-24,40-60` e `src/lib/actions/notifications.ts:14-16,236-238`.
  * **Fato observado:**
    1. **Fluxo quebrado:** O endpoint `/api/cron/notifications` lista usuários com `createAdminClient()` (Service Role), mas em seguida chama `syncAndGenerateNotifications(record.user_id)` em loop sequencial (N+1 usuários). Dentro de `syncAndGenerateNotifications`, o cliente instanciado é `createClient()` (cliente SSR baseado em cookies, sem sessão de usuário no contexto do cron). Como todas as tabelas têm RLS exigindo `auth.uid() = user_id` e `REVOKE ALL FROM anon`, as queries do cron falham ou retornam vazio para todos os usuários.
    2. **Segurança:** A linha 16 define `const cronSecret = process.env.CRON_SECRET || 'financeiro_cron_secret_key_2026'`, aceito inclusive via query string `?secret=`. Caso `CRON_SECRET` não esteja configurado em produção, o endpoint fica exposto a qualquer chamador com o segredo padrão no código.
    3. **Superfície de Server Action:** `getNotificationPreferences(targetUserId?)` e `syncAndGenerateNotifications(targetUserId?)` são Server Actions públicas (`'use server'`) que aceitam `targetUserId` diretamente do cliente (mitigado no banco apenas pelo RLS da sessão autenticada).

* **`AUD-TEC-011` — Cobertura de testes restrita a utilitários puros e excluída do type-checking** (`confirmed`)
  * **Evidência:** 27 arquivos `*.test.ts` em `src/lib/` e `src/components/layout/MobileBackButton.test.ts`; `tsconfig.json:33`.
  * **Fato observado:** A suíte Vitest possui 27 arquivos de teste unitário cobrindo funções utilitárias puras (datas, máscaras, analytics, regras de cartão/recorrência/amortização) e `dev-sandbox.test.ts`. **Não existem** testes de integração para Server Actions financeiras (`dashboard`, `transactions`, `accounts`, `credit-cards`, `sales`, `subscriptions`, `recurrences`), **não existem** testes de componentes React/UI, **não existem** testes de políticas RLS/RPCs no PostgreSQL e **não existem** testes E2E. Adicionalmente, `tsconfig.json:33` exclui `**/*.test.ts` e `**/*.test.tsx` da verificação de tipos.
