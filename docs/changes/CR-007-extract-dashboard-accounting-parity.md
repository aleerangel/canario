---
doc_id: CR-007
title: Corrigir divergência contábil entre /extrato e /painel (paginação e dupla contagem de cartão)
status: verified
normative: false
owner_scope: change-management
change_level: 1
depends_on:
  - GOV-006
  - PRD-002
  - PRD-003
  - CTR-001
last_updated: 2026-12-28
---

# Solicitação de Mudança `CR-007` — Corrigir divergência contábil entre `/extrato` e `/painel`

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** Aplicação Web/PWA (`/extrato` vs. `/painel`), competência `Dez 2026`, escopo `Todos`, sem filtros adicionais.
- **Sintoma observado:** Para exatamente o mesmo mês (`2026-12`) e escopo (`all`), as duas telas exibem totais consolidados fortemente divergentes:
  - **`/extrato`:** Entradas `R$ 2.693,33` · Despesas líquidas `R$ 2.823,28` · Balanço consolidado `-R$ 129,95` (com exatamente **`50 lançamentos`** listados).
  - **`/painel`:** Entradas `R$ 4.585,96` · Despesas `R$ 2.174,06` · Balanço realizado `R$ 2.411,90`.
  - Observe que em `/extrato` as **Entradas são menores** (`-R$ 1.892,63`) **e ao mesmo tempo** as **Despesas são maiores** (`+R$ 649,22`), invertendo o sinal do balanço do mês.
- **Comportamento esperado:**
  - Conforme [`PRD-002`](../product/02-domain-and-business-rules.md) (`BR-002`, `BR-003`, `BR-008`), [`PRD-003`](../product/03-functional-requirements.md) (`REQ-003`, `REQ-009`) e [`CTR-001`](../architecture/03-contracts-and-interfaces.md), o resumo mensal de `/extrato` (no mesmo mês e escopo, sem filtros adicionais) deve bater **ao centavo** com o `monthlySummary` de `/painel` (tanto em **Consolidado** quanto em **Previsto**):
    1. Considerando **100% dos lançamentos** que satisfazem os filtros ativos (nunca truncado à página de 50 itens);
    2. Em **regime de caixa estrito** (`BR-002`), excluindo `transfer`, `balance_adjustment` e `yield` (`BR-003`), abatendo `refund`, e **sem duplicar** compras no cartão de crédito com o pagamento da fatura (`BR-008`).

---

## 2. Causa-Raiz Comprovada no Código

A inspeção em modo estritamente somente-leitura em `src/server/**`, `src/domain/**`, `src/web/features/extract/**` e `src/web/features/dashboard/**` comprovou **duas causas-raiz independentes** atuando simultaneamente (e descartou filtros de data e `kind`, que estão alinhados):

### Causa-Raiz 1 — Totalização client-side truncada à 1ª página de 50 lançamentos (explica Entradas menores em `/extrato`)
1. `src/web/features/extract/extract-page.tsx` (linhas `202–210`): consulta `GET /api/v1/transactions` com `limit: 50` via `useTransactionsInfiniteQuery`.
2. `src/server/modules/transactions/service.ts` (`listTransactions`, linhas `78–194`): retorna exclusivamente `{ transactions, nextCursor }` com no máximo `query.limit` (`50`) linhas ordenadas por `COALESCE(paid_date, due_date) DESC, id DESC` (linhas `146–154`), **sem** calcular nem retornar o resumo agregado nem a contagem total (`totalCount`) do recorte filtrado no banco.
3. `src/web/features/extract/extract-page.tsx` (linhas `260–268`): computa o card de resumo no cliente chamando `calculateMonthlySummary(allTransactions, month)` sobre `pages.flatMap((page) => page.transactions)` — isto é, **somente sobre os 50 lançamentos carregados na 1ª página**.
4. Como `Dez 2026` possui mais de 50 lançamentos, todas as movimentações mais antigas do mês (páginas 2+) são **silenciosamente omitidas** do resumo, do contador `"50 lançamentos"` (`extract-page.tsx:693–697`) e também da exportação PDF (`extract-page.tsx:471–482`, violando `REQ-009` critério 5).

### Causa-Raiz 2 — Dupla contagem de despesas de cartão de crédito em `/extrato` (explica Despesas maiores mesmo com menos itens carregados)
1. **Como o pagamento de fatura é persistido no banco (`src/server/modules/cards/service.ts`, `payInvoice`, linhas `1064–1124`):**
   - Compras no cartão nascem em `transactions` com `kind = 'expense'`, `accountId = null`, `creditCardId = <card>`, `invoiceId = <invoice>`, `status = 'pending'` (`src/server/modules/transactions/service.ts:276–304`).
   - Ao pagar a fatura, `payInvoice` executa **duas** gravações em `transactions`:
     1. Insere a transação de caixa (`cashTx`, linhas `1065–1087`): `kind = 'expense'`, `status = 'paid'`, `accountId = payingAccount.id`, **`creditCardId = null`**, `invoiceId = null`, vinculada a `invoice_payments.transaction_id`;
     2. Atualiza os itens individuais da fatura (`creditCardId IS NOT NULL`, `invoiceId = invoice.id`, linhas `1105–1124`) para **`status = 'paid'`, `paidDate = paidDate`**, `invoicePaymentId = paymentRow.id`.
2. **Como `/painel` evita dupla contagem (`src/server/modules/dashboard/service.ts`):**
   - Na CTE `paid_evolution` (linhas `325–348`), aplica explicitamente **`AND t.credit_card_id IS NULL`** (linha `342`). Assim, contabiliza no Consolidado apenas a saída real de caixa (`cashTx`, pagamento da fatura) e exclui os itens individuais do cartão (`BR-002` / `BR-008`).
   - Na CTE `month_pending_summary` (linhas `349–370`), também filtra **`AND t.credit_card_id IS NULL`** (linha `365`) e soma separadamente `monthOpenInvoicesExpenseCents` (saldo restante `remainingCents` de faturas abertas vencendo no mês, linhas `549–551` e `719–722`).
3. **Como `/extrato` duplica as despesas de cartão:**
   - `listTransactions` (`src/server/modules/transactions/service.ts:84–144`) retorna **ambos** na lista do mês: a transação `Pagamento fatura ...` (`creditCardId: null`, `status: 'paid'`) **e** todos os itens individuais da fatura pagos naquela mesma `paidDate` (`creditCardId: <uuid>`, `status: 'paid'`).
   - `calculateMonthlySummary` (`src/domain/ledger.ts:89–183`) recebe `MonthlyLedgerItem` (que sequer possui `creditCardId`) e soma toda linha `kind = 'expense'` (abatendo `refund`). Consequentemente, **cada despesa paga no cartão de crédito é somada duas vezes** no card de resumo do `/extrato` (uma vez pelo item da compra e outra pelo pagamento da fatura).
   - Para pendências de cartão (`status = 'pending'`), o `/extrato` soma os itens pendentes individualmente em vez do saldo restante das faturas abertas (`remainingCents`, que já abate pagamentos parciais genéricos `invoice_payments`), podendo divergir também na linha `Prev.`.

### Verificações Adicionais (hipóteses descartadas e achado correlato)
- **Datas (`paid_date` vs. `due_date`) — ALINHADAS:** `listTransactions` (`src/server/modules/transactions/service.ts:86–102`) filtra `status = 'paid'` por `paid_date` e `status = 'pending'` por `due_date`, idêntico a `dashboard/service.ts` (`lines 344–345, 367–368`) e `BR-002`.
- **Neutralidade de `kind` (`transfer`, `balance_adjustment`, `yield`) — ALINHADA:** ambos excluem esses tipos (`src/domain/ledger.ts:126–128` e `dashboard/service.ts:343, 366`), conforme `BR-003`.
- **Achado correlato incluído no escopo aprovado:** em `src/server/modules/wrapped/service.ts` (`current_totals`, linhas `110–124`; `previous_totals`, linhas `125–139`), as CTEs SQL também **não** possuem `AND t.credit_card_id IS NULL`, o que causa a mesma dupla contagem de despesas de cartão na Retrospectiva Mensal (`/retrospectiva`, `REQ-013`). A correção deste filtro foi aprovada para compor o `CR-007`.

---

## 3. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 1 (Tático / Bug contábil)** — corrige divergência para restaurar aderência estrita às regras já aprovadas (`BR-002`, `BR-003`, `BR-008`, `REQ-003`, `REQ-009`), usando extensão **aditiva e retrocompatível** na resposta de `GET /api/v1/transactions` sem quebrar contratos de `CTR-001`.
- **Papéis da Onda 3 envolvidos:**
  - `AGT-BE-001` (`src/server/modules/transactions/service.ts`, `src/server/modules/wrapped/service.ts`, `src/domain/ledger.ts`, `src/domain/contracts/transactions.ts`, e testes em `tests/unit/domain/ledger.test.ts` e `tests/integration/mod002-transactions-and-batch.test.ts` / `mod006-dashboard.test.ts` / `mod008-wrapped-notifications-cron.test.ts`);
  - `AGT-FE-001` (`src/web/features/extract/extract-page.tsx`, `src/web/features/extract/use-transactions.ts` se necessário, e testes em `tests/components/features/extract-and-transaction-sheet.test.tsx`);
  - `AGT-QA-001` (`tests/e2e/extract-and-transaction-sheet.spec.ts` / validação em `390×844` e `1920×1080` + `axe-core`).
- **Módulos / Telas / Specs afetados:**
  - `MOD-002` (`GET /api/v1/transactions`) e tela `/extrato` (`UX-SCR-002`), incluindo card de resumo, contador de lançamentos e exportação PDF.
  - Nenhuma alteração de layout estrutural, tokens (`DS-001`) ou componentes base (`DS-002`).
  - **Desempenho (`NFR-PERF-001` / orçamento 10 ms CPU):** a agregação SQL do resumo e `COUNT(*)` no Postgres reaproveita os índices SARGable existentes (`idx_tx_paid_month`, `idx_tx_pending_due`, `idx_tx_extract_cursor`) em leitura pura (zero escrita em `GET`).
  - **Offline PWA (`ADR-005`):** o resumo e `totalCount` vêm no próprio payload JSON de `GET /api/v1/transactions` já cacheado pelo TanStack Query / SW.
- **Riscos de regressão:**
  1. **Filtro por `categoryId`, `creditCardId`, `invoiceId` ou busca `q` no `/extrato`:** `cashTx` ("Pagamento fatura") tem `categoryId = null` (`cards/service.ts:1082`). Se a query SQL aplicasse cegamente `credit_card_id IS NULL` em *todos* os filtros, filtrar `/extrato` por categoria (ex.: `"Alimentação"`) ou por cartão zeraria compras de cartão no resumo. É obrigatório tratar explicitamente os dois modos de agregação (ver Seção 4).
  2. **Pagamentos parciais genéricos de fatura (`BR-008`):** no Previsto (`planned`), somar itens pendentes do cartão em vez de `remainingCents` da fatura causaria divergência com `/painel` quando houver pagamento parcial genérico ou estorno parcial.
  3. **Exportação PDF em meses com `> 50` lançamentos:** precisa buscar todas as páginas do recorte antes de gerar o PDF (com proteção de loading/trava de clique) para não exportar apenas 50 linhas.
  4. **Compatibilidade com testes existentes:** mocks de `GET /api/v1/transactions` em `tests/components/` e `tests/e2e/helpers/` devem suportar (ou fornecer) os novos campos aditivos `summary` e `totalCount` com fallback seguro.

---

## 4. Proposta de Solução

### 4.1 Backend e Domínio (`AGT-BE-001`)
1. **Estender `ListTransactionsResponse` em `src/server/modules/transactions/service.ts` (aditivo, retrocompatível):**
   - Adicionar `totalCount: number` e `summary: { consolidated: { incomeCents: number; expenseCents: number; balanceCents: number }; planned: { incomeCents: number; expenseCents: number; balanceCents: number } }`.
   - Executar a agregação SQL sobre o **mesmo conjunto de filtros (`filterConditions`) sem `cursor` e sem `limit`** (zero escrita em `GET`), em paralelo ou CTE única no Postgres:
     - **Modo Caixa (padrão — quando `!query.creditCardId && !query.invoiceId && !query.categoryId && !query.q`):**
       - **Consolidado (`status = 'paid'`):** agrega sobre transações filtradas com `credit_card_id IS NULL` e `kind IN ('income', 'expense', 'refund')` (`income` soma em `incomeCents`; `expense` soma e `refund` subtrai em `expenseCents`), espelhando exatamente `dashboard/service.ts:325–348`.
       - **Previsto (`planned`):** soma ao Consolidado as pendências filtradas (`status = 'pending'`, `credit_card_id IS NULL`, `kind IN ('income', 'expense', 'refund')`) **+** quando aplicável (`query.month` presente, `query.status !== 'paid'`, `!query.accountId`, `query.scope !== 'business'` e `(!query.kind || query.kind === 'expense')`), soma o saldo restante (`remainingCents`) das faturas abertas cuja `due_date` pertence ao mês (`monthOpenInvoicesExpenseCents`), espelhando exatamente `dashboard/service.ts:549–551` e `719–722`.
     - **Modo Itemizado (quando o usuário filtra por `categoryId`, `creditCardId`, `invoiceId` ou `q`):**
       - Agrega os lançamentos que casam com o filtro (`kind IN ('income', 'expense', 'refund')`), excluindo transações de pagamento de fatura (`NOT EXISTS (SELECT 1 FROM invoice_payments ip WHERE ip.transaction_id = t.id AND ip.user_id = ...)`) — exatamente o mesmo padrão de `dashboard/service.ts:391–394` (`category_month_paid`) — evitando dupla contagem mesmo quando uma busca textual ou filtro retornar ambos.
2. **Domínio puro (`src/domain/ledger.ts`):**
   - Incluir `creditCardId?: string | null` em `MonthlyLedgerItem` e respeitar a exclusão de itens de cartão no modo caixa quando a função `calculateMonthlySummary` for usada como fallback ou em testes unitários, preservando compatibilidade com chamadores existentes.
3. **Retrospectiva Mensal (`src/server/modules/wrapped/service.ts`, aprovado no escopo):**
   - Adicionar `AND t.credit_card_id IS NULL` em `current_totals` e `previous_totals` (`lines 110–139`), eliminando a mesma dupla contagem de despesas de cartão em `/retrospectiva` e garantindo paridade com `/painel` (`REQ-013`).

### 4.2 Frontend `/extrato` (`AGT-FE-001`)
1. **`src/web/features/extract/extract-page.tsx`:**
   - Usar `serverSummary = transactionsQuery.data?.pages[0]?.summary` como fonte primária do card **"Resumo do extrato filtrado"** (com fallback seguro apenas se ausente em caches antigos).
   - Usar `totalCount = transactionsQuery.data?.pages[0]?.totalCount ?? allTransactions.length` no cabeçalho da lista: exibir `"{totalCount} lançamentos"` quando todos estiverem carregados ou `"Exibindo {allTransactions.length} de {totalCount} lançamentos"` enquanto `hasNextPage` for verdadeiro.
   - Em **`handleExportPdf`**: quando `transactionsQuery.hasNextPage` for `true`, paginar automaticamente via `fetchTransactions` até coletar 100% dos lançamentos do recorte filtrado (respeitando todos os filtros ativos) e passar o `serverSummary` oficial para `generateExtractPdf` (`REQ-009` critério 5).

### Alternativa avaliada (descartada)
- *Carregar todas as páginas automaticamente no `/extrato` sem paginação:* descartada por degradar performance em meses volumosos (`NFR-PERF-001`), violar paginação por cursor determinístico de `CTR-001` e ainda não resolver sozinha a dupla contagem de cartão sem lógica duplicada no cliente.

---

## 5. Critérios Objetivos de Aceitação

- [x] **Paridade exata `/extrato` × `/painel` (Consolidado e Previsto):** Em um mês com `> 50` lançamentos (forçando múltiplas páginas com `limit=50`), compras no cartão de crédito, estorno (`refund`), pagamento integral e pagamento parcial genérico de fatura, transferências (`transfer`), ajuste de saldo (`balance_adjustment`) e rendimento (`yield`), `GET /api/v1/transactions?month=YYYY-MM&limit=50` retorna `summary.consolidated` e `summary.planned` **idênticos ao centavo** a `GET /api/v1/dashboard?month=YYYY-MM&scope=all` (`monthlySummary.consolidated` e `monthlySummary.planned`).
- [x] **Paridade por escopo (`personal` e `business`):** `GET /api/v1/transactions?month=YYYY-MM&scope=personal` e `scope=business` batem ao centavo com `GET /api/v1/dashboard` no respectivo escopo.
- [x] **Filtros específicos preservados:** Filtrar `/extrato` por `categoryId` (categoria com compras no cartão) ou `creditCardId` contabiliza corretamente os itens daquela categoria/cartão sem zerá-los e sem duplicar com `Pagamento fatura`.
- [x] **UI `/extrato` e contador de lançamentos:** Com `> 50` lançamentos no mês, o card de resumo exibe imediatamente os totais completos do mês (antes de clicar em "Carregar mais") e o contador indica claramente o total do recorte (`Exibindo 50 de N lançamentos`), mantendo integridade visual em `390×844` e `1920×1080`.
- [x] **Exportação PDF completa:** Ao exportar PDF com `> 50` lançamentos, o PDF inclui todos os lançamentos do recorte filtrado e o resumo consolidado idêntico ao exibido na tela (`REQ-009`).
- [x] **Paridade `/retrospectiva` × `/painel` (Cartão de Crédito):** Com fatura paga no mês, `GET /api/v1/wrapped?month=YYYY-MM` retorna `incomeCents`, `expenseCents` e `balanceCents` idênticos ao centavo a `GET /api/v1/dashboard?month=YYYY-MM&scope=all` (sem duplicar itens da fatura com o pagamento da fatura, `REQ-013`).
- [x] **Testes de regressão automatizados:**
  - Teste de integração Postgres real (`tests/integration/`) cobrindo paridade `/extrato` × `/painel` × `/retrospectiva` com `> 50` lançamentos + cartão pago/parcial + estorno + transferências/ajustes/rendimento + zero escrita em `GET`;
  - Teste unitário em `tests/unit/domain/ledger.test.ts` e teste de componente em `tests/components/features/extract-and-transaction-sheet.test.tsx`;
  - Validação E2E Playwright (`390×844` e `1920×1080`) sem violações `axe-core`.
- [x] **CI verde:** Todos os 4 portões de `GOV-CI-001` (`docs-and-static`, `unit-and-components`, `integration-postgres`, `build-and-e2e`) passando sem erros.

---

## 6. Verificação e Fechamento

- **Branch de execução:** `fix/cr-007-extract-dashboard-accounting-parity`
- **Data de verificação:** `2026-12-28`
- **Parecer Independente (`AGT-QA-001`):** **Aprovado** (0 defeitos bloqueantes).
- **Commits da entrega (auditoria estrita de `write_scope` entre etapas):**
  1. `d8da8cf` — `docs(cr): registrar CR-007 aprovado para paridade contábil entre extrato, painel e retrospectiva`
  2. `2516fa6` (`AGT-BE-001`) — `fix(backend): garante paridade contabil entre extrato, painel e retrospectiva (CR-007)`
  3. `5efa5ae` (`AGT-FE-001`) — `fix(frontend): usa resumo oficial, totalCount e paginação completa no PDF do extrato (CR-007)`
  4. `fa2fb5f` (`AGT-QA-001`) — `test(e2e): valida resumo oficial, totalCount e PDF paginado em /extrato com mais de 50 lançamentos (CR-007)`
- **Evidências dos 4 Portões do CI (`GOV-CI-001`):**
  - **Portão 1 (`docs-and-static`):** `validate-docs.py --strict-approved` OK (29 documentos canônicos / 52 arquivos Markdown), `npm run typecheck` OK, `npm run lint` OK.
  - **Portão 2 (`unit-and-components`):** `npm run test:unit` (19 arquivos / 87 testes passando) e `npm run test:components` (21 arquivos / 102 testes passando).
  - **Portão 3 (`integration-postgres`):** PostgreSQL 16 (`postgres:16-alpine` + `db:migrate` do zero) + `npm run test:integration` (10 arquivos / 43 testes passando, incluindo `tests/integration/cr007-extract-dashboard-wrapped-parity.test.ts`).
  - **Portão 4 (`build-and-e2e`):** `npm run build` OK + `npm run test:e2e` Playwright em `iphone-390` (`390×844`) e `desktop-1920` (`1920×1080`) com **123 passando, 1 skipped** e 0 violações críticas/sérias no `axe-core`.
