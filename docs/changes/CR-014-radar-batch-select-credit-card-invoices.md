---
doc_id: CR-014
title: Seleção e ações em lote para faturas de cartão no Radar de vencimentos
status: verified
normative: false
owner_scope: change-management
change_level: 2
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

# Solicitação de Mudança `CR-014` — Seleção e ações em lote para faturas de cartão no Radar de vencimentos

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** `/painel` — bloco **Radar de vencimentos** (Mobile iOS PWA `390×844` e Desktop `1920×1080`) + API `POST /api/v1/transactions/batch`.
- **Sintoma observado:**
  1. Ao acionar o botão **`Selecionar`** no **Radar de vencimentos**, despesas comuns exibem checkbox e podem ser marcadas para **`Reservar`** ou **`Quitar lote`**, mas **faturas de cartão de crédito** listadas no mesmo Radar (ex.: `Fatura Nubank (2027-01)`, `Fatura Nubank (2027-02)`) **não exibem checkbox** e, se clicadas mesmo com o modo de seleção ativo, redirecionam para `/carteira/cartoes` em vez de alternar seleção.
  2. *(Achado visual correlato no Radar)* Ao ativar o modo **`Selecionar`**, as linhas de despesas comuns exibem o texto visível **`Selecionar <Nome>`** ao lado do checkbox dentro do `leadingSlot`, duplicando visualmente o título da despesa exibido logo ao lado (diferente de `/extrato`, onde o rótulo do checkbox fica oculto visualmente com `sr-only`).
- **Comportamento esperado (`PRD-003` `REQ-006`/`REQ-008`/`REQ-009`, `UX-001` `UX-IA-003`, `DS-002` `DS-COMP-003`):**
  1. O **Radar de Próximos Vencimentos** lista tanto despesas pendentes quanto faturas de cartão em aberto (`REQ-003`), e o modo de seleção múltipla em lote (`UX-IA-003`, `DS-COMP-003`) deve permitir selecionar **despesas comuns e faturas de cartão** (isoladas ou combinadas) para **`Reservar`** na *Caixinha de Contas* (`REQ-006`, `REQ-008` CA4) ou **`Quitar lote`** (`REQ-008`, `REQ-009`, `BR-008`), executando em transação ACID única com chave de idempotência (`BR-012`, `DB-TX-001`).
  2. O checkbox na linha do Radar deve exibir apenas a caixa selecionável (sem repetir visualmente `Selecionar <Nome>` ao lado do título), mantendo `<label htmlFor>` com `sr-only` em paridade com `/extrato` e preservando acessibilidade WCAG 2.1 AA e WCAG 2.5.3.

---

## 2. Causa-Raiz Comprovada no Código

### 2.1 Frontend (`/painel` — `src/web/features/dashboard/dashboard-page.tsx`)
1. **Exclusão explícita de faturas na seleção:**
   - Linhas `278–284`: `selectedRadarItems` filtra `item.itemType !== 'invoice'`, impedindo que faturas entrem na contagem ou no total (`selectedRadarTotalCents`, linhas `285–288`).
   - Linhas `1031–1032` e `1052–1060`: `const isInvoiceItem = item.itemType === 'invoice'` bloqueia a renderização do `Checkbox` no `leadingSlot` (`radarSelecting && !isInvoiceItem ? <Checkbox ... /> : undefined`).
   - Linhas `1110–1120`: o `onClick` da `ListRow` verifica `if (isInvoiceItem) { onNavigate?.('/carteira/cartoes'); return; }` **antes** de verificar `if (radarSelecting)`, redirecionando o usuário mesmo em modo de seleção.
   - Linhas `398–413`: `handleRadarBatch` envia apenas `transactionIds: selectedRadarItems.map((item) => item.id)` para `POST /api/v1/transactions/batch`.
2. **Rótulo visível repetido `Selecionar <Nome>`:**
   - `src/web/components/ui/checkbox.tsx` (linhas `47–58`) renderiza `<label htmlFor={checkboxId}><span className="block">{label}</span>...</label>` visivelmente por padrão.
   - Em `/extrato` (`src/web/features/extract/extract-page.tsx`, linhas `975–980`), o `Checkbox` recebe `className="[&>label]:sr-only"`, mantendo o `<label>` acessível sem duplicar texto na tela.
   - Em `/painel` (`src/web/features/dashboard/dashboard-page.tsx`, linhas `1054–1058`), `className="[&>label]:sr-only"` foi omitido, expondo o texto `Selecionar ${item.description}` visivelmente no `leadingSlot`.
   - **Avaliação WCAG 2.5.3 (`label-content-name-mismatch`):** O critério WCAG 2.5.3 exige que o nome acessível contenha o texto visível **quando o próprio controle possui rótulo textual visível**. Como o checkbox do `leadingSlot` sem texto visível é um controle gráfico puro (o texto visível da linha pertence ao `<button>` adjacente na `ListRow`), aplicar `sr-only` no `<label htmlFor>` com `Selecionar ${item.description}` **não** viola WCAG 2.5.3, satisfaz `DS-A11Y-001` (`htmlFor`/`id` semântico), mantém compatibilidade com `getByRole('checkbox', { name: 'Selecionar ...' })` e iguala visualmente o Radar ao `/extrato`.

### 2.2 Backend e Contratos (`src/domain/contracts/transactions.ts`, `src/server/modules/transactions/service.ts`, `CTR-001`)
1. **Contrato fechado a `transactionIds`:**
   - `docs/architecture/03-contracts-and-interfaces.md` (`CTR-001`, seção 2.2, linha `85`) especifica `POST /api/v1/transactions/batch` apenas com `{ action: 'settle' | 'reserve', transactionIds[], accountId?, billsPocketAccountId? }`.
   - `src/domain/contracts/transactions.ts` (`batchTransactionsSchema`, linhas `215–234`) valida estritamente `.strict()` com `transactionIds` obrigatório (`min(1)`, `max(50)`), sem campo `invoiceIds`.
2. **Serviço de lote não suporta `credit_card_invoices`:**
   - `src/server/modules/transactions/service.ts` (`batchTransactions`, linhas `1234–1445`) consulta apenas a tabela `transactions` (`inArray(transactions.id, uniqueIds)`).
   - Embora o banco (`DB-001`: `expense_reservations` com `invoice_id` e `UNIQUE (bills_pocket_account_id, invoice_id)`, `invoice_payments`) e os serviços individuais (`wallet/service.ts:1530–1641` para reserva de fatura; `cards/service.ts:730–1174` para `resolveDefaultPayingAccount` e `payInvoice`) já implementem integralmente reservas e pagamentos de faturas, `batchTransactions` ainda não executa esses fluxos para `invoiceIds`.
   - No `GET /api/v1/dashboard` (`src/server/modules/dashboard/service.ts`, linhas `590–610`), as faturas já chegam no array `radar[]` com `id: inv.id`, `itemType: 'invoice'`, `invoiceId: inv.id`, `amountCents: remainingCents`, `reservedCents`, `uncoveredCents`, `coverageStatus` e `version` — portanto não há lacuna na leitura do Radar.

---

## 3. Análise de Impacto, Casos de Borda e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 2** — exige atualização normativa prévia em [`CTR-001`](../architecture/03-contracts-and-interfaces.md) (seção 2.2, `POST /api/v1/transactions/batch`) para incluir `invoiceIds?`, tornar `transactionIds?` opcional desde que a soma `transactionIds.length + invoiceIds.length` fique entre `1` e `50`, e documentar `invoices[]` na resposta. Não altera regras contábeis (`BR-*`) nem schema relacional (`DB-001` / migrations Drizzle).
- **Papéis da Onda 3 envolvidos:**
  1. Atualização normativa de `CTR-001` + `doc-guardian` (`AGT-GOV-001`) + `validate-docs.py --strict-approved`;
  2. `AGT-BE-001` (`src/domain/contracts/transactions.ts`, `src/server/modules/transactions/service.ts`, extração/reuso de helper transacional em `src/server/modules/cards/` se necessário, `tests/unit/`, `tests/integration/`);
  3. `AGT-FE-001` (`src/web/features/dashboard/dashboard-page.tsx`, `tests/components/features/dashboard-page.test.tsx`);
  4. `AGT-QA-001` (`tests/e2e/helpers/slice2-mock.ts`, `tests/e2e/dashboard.spec.ts`, auditoria visual `390px` + Desktop e `axe-core` WCAG 2.1 AA).
  *(Não exige alteração em `src/web/components/ui/**` nem `AGT-UI-001` se mantido o padrão `className="[&>label]:sr-only"` de `extract-page.tsx:979`.)*
- **Módulos / Telas / Specs afetados:**
  - `CTR-001` (seção 2.2);
  - `MOD-002` (`src/domain/contracts/transactions.ts`, `src/server/modules/transactions/service.ts`) em cooperação com `MOD-004` (`src/server/modules/cards/`);
  - `/painel` (`src/web/features/dashboard/dashboard-page.tsx`);
  - `/extrato` (`extract-page.tsx`): zero quebra (contrato 100% retrocompatível para chamadas contendo apenas `transactionIds`).
  - **Offline (`ADR-005`):** `useBatchTransactionsMutation` (`src/web/features/extract/use-transactions.ts:229–241`) é hoje operação *online-only* com feedback de erro seguro (`stateMutated: false`); não exige mudança em `OutboxMutation`.

### Matriz de Casos de Borda Obrigatórios

| Caso de Borda | Regra / Invariante | Comportamento Exigido no Lote |
| :--- | :--- | :--- |
| **Fatura parcialmente reservada** (`0 < reserved < remaining`) | `BR-004`, `REQ-006` | **`reserve`:** calcula `uncoveredCents = remainingCents - currentReservedOnInvoice` e incrementa (via `UPDATE` + `version + 1`) a reserva existente na `bills_pocket` (ou faz `INSERT` se a reserva anterior pertencer a outra `bills_pocket`).<br>**`settle`:** quita `remainingCents`; se paga pela `bills_pocket` vinculada, consome a reserva e verifica saldo livre apenas sobre o excedente descoberto; se paga por outra conta (ex.: operacional padrão), **libera automaticamente** todas as reservas da fatura. |
| **Fatura já 100% reservada** (`uncoveredCents = 0`) | `BR-004`, `REQ-006` | **`reserve`:** *no-op* seguro (`addCents = 0`), idêntico ao comportamento atual de despesas comuns já 100% reservadas (`transactions/service.ts:1343–1351`), sem duplicar reserva e sem falhar o lote.<br>**`settle`:** quita integralmente `remainingCents`; libera automaticamente a reserva na `bills_pocket` quando paga por conta operacional (ou consome 100% da reserva se `accountId` for a própria `bills_pocket`). |
| **Fatura parcialmente paga** (`status = 'partially_paid'`, `paidTotalCents > 0`, `remainingCents > 0`) | `BR-008`, `REQ-008` | **`reserve`:** usa `remainingCents` (e nunca `netTotalCents` bruto) para calcular `uncoveredCents`.<br>**`settle`:** registra `invoice_payments` (`paymentType: 'full'`) no valor exato de `remainingCents`, cria transação de caixa `out` na conta pagadora, marca como `paid` apenas os itens ainda `pending` da fatura (preservando `paid_at` e `account_id` do que já foi pago) e sincroniza `credit_card_invoices.status = 'paid'`. |
| **Fatura já quitada/zerada** (`remainingCents <= 0`) ou inexistente | `DB-TX-001`, `BR-008` | Rejeita todo o lote com `422 VALIDATION_ERROR` (`stateMutated: false`) e rollback integral (*all-or-nothing*). |
| **Conta padrão ao quitar fatura em lote** (`accountId` omitido) | `BR-008` | Reutiliza a resolução canônica de `cards/service.ts:730–783` (`resolveDefaultPayingAccount`): prioriza `card.defaultAccountId` (se ativa e `role = 'operational'`), senão a primeira conta `operational` ativa (`ORDER BY created_at ASC, id ASC`), **nunca** `emergency_reserve` ou `goal_pocket`. Sem conta operacional ativa, falha todo o lote com `422 VALIDATION_ERROR` (`stateMutated: false`). |
| **Saldo livre insuficiente na `bills_pocket`** | `BR-004`, `DB-TX-001` | **`reserve`:** soma `totalNeededCents` de **todas** as despesas + **todas** as faturas antes de gravar qualquer reserva e valida `Σ(reservas) + totalNeededCents <= saldo_atual`; se insuficiente, retorna `409 POCKET_INSUFFICIENT_FREE_BALANCE` (`stateMutated: false`) sem gravar nenhuma reserva.<br>**`settle` via `bills_pocket`:** valida saldo livre após consumo de reserva item a item; qualquer violação faz rollback total. |
| **Idempotência e concorrência** | `BR-012`, `DB-TX-001` | Transação SQL única (`executeIdempotentTransaction`); reenvio com a mesma `Idempotency-Key` retorna exatamente a mesma resposta `200` sem duplicar `invoice_payments`, transações de caixa ou reservas. Locks `FOR UPDATE` em ordem determinística (`id ASC`) para prevenir deadlocks. |
| **Lote misto (despesas + faturas) ou apenas faturas** | `REQ-009`, `UX-IA-003` | `processedCount = transactions.length + invoices.length`. Em falha no 2º ou último item (seja despesa ou fatura), rollback integral garante `stateMutated: false`. |

- **Riscos de regressão:**
  - Quebrar chamadas legadas que enviam apenas `transactionIds` (de `/extrato` ou testes existentes) — mitigado mantendo `transactionIds` e `invoiceIds` opcionais com validação cruzada `1 <= uniqueTx + uniqueInv <= 50` e preservando todos os campos existentes da resposta.
  - Deadlock em lotes mistos envolvendo a mesma `bills_pocket` ou conta operacional — mitigado bloqueando contas, cartões, faturas e transações em ordem determinística por UUID (`ORDER BY id ASC`).
  - Duplicação de cálculo financeiro de fatura — mitigado reutilizando `computeInvoiceFinancialsInExecutor`, `recalculateAndSyncInvoiceState` (`cards/invoice-helpers.ts`) e extraindo helper transacional compartilhado de quitação integral de fatura a partir de `cards/service.ts` (`resolveDefaultPayingAccount` + fluxo `full` de `payInvoice`).
  - Regressão visual/A11y no Radar ao ocultar o rótulo visível do checkbox — mitigado mantendo `<label htmlFor>` com `sr-only` (padrão já aprovado em `/extrato`) e verificando com `axe-core` + alvo de toque `≥ 44×44px` em `390×844`.

---

## 4. Proposta de Solução

### 4.1 Atualização Normativa (`CTR-001`)
Atualizar a seção `2.2` de [`docs/architecture/03-contracts-and-interfaces.md`](../architecture/03-contracts-and-interfaces.md) para documentar:
- **`POST /api/v1/transactions/batch`** aceita `{ action: 'settle' | 'reserve', transactionIds?: UUID[], invoiceIds?: UUID[], accountId?: UUID, billsPocketAccountId?: UUID, paidDate?: YYYY-MM-DD }`, exigindo entre `1` e `50` alvos únicos no somatório `transactionIds + invoiceIds` (retrocompatível com chamadas que enviam apenas `transactionIds`).
- Retorna `200` com `{ action, processedCount, transactions: TransactionDto[], invoices: BatchInvoiceResultDto[] }` (onde cada item de `invoices` inclui `id`, `status`, `remainingCents`, `reservedCents`, `uncoveredCents`, `coverageStatus`, `version`).
- Executa atomicamente em transação SQL única (`DB-TX-001`) com `Idempotency-Key` (`BR-012`), aplicando `BR-004` em reservas/liberações e `BR-008` (conta operacional padrão quando `accountId` omitido) na quitação de faturas.

### 4.2 Domínio e Backend (`AGT-BE-001`)
1. **`src/domain/contracts/transactions.ts`:**
   - Evoluir `batchTransactionsSchema` para aceitar `transactionIds: z.array(z.string().uuid()).default([])` e `invoiceIds: z.array(z.string().uuid()).default([])`, com `.superRefine` garantindo:
     - `unique(transactionIds).length + unique(invoiceIds).length >= 1` e `<= 50`;
     - `billsPocketAccountId` obrigatório quando `action === 'reserve'`.
2. **`src/server/modules/cards/` (`invoice-helpers.ts` / `service.ts`):**
   - Extrair helper transacional reutilizável `settleInvoiceFullInTx(tx, { userId, invoice, overrideAccountId, paidDate, now })` (compartilhando `resolveDefaultPayingAccount` e a lógica de `payInvoice` modo `'full'`) para evitar divergência de regra contábil entre pagamento individual e lote.
3. **`src/server/modules/transactions/service.ts` (`batchTransactions`):**
   - Carregar e travar (`FOR UPDATE`, `ORDER BY id ASC`) `uniqueTransactionIds` (quando não vazio) e `uniqueInvoiceIds` (quando não vazio), validando que 100% dos IDs existem e pertencem ao `userId`.
   - Em `action === 'settle'`:
     - Quitar cada transação via `settleSingleTransactionInTx`;
     - Quitar cada fatura via `settleInvoiceFullInTx` (usando `input.accountId` se informado ou conta operacional padrão `BR-008`, consumindo/liberando reservas `BR-004`, criando `invoice_payments` + transação de caixa e marcando itens `pending` da fatura como `paid`).
   - Em `action === 'reserve'`:
     - Travar `bills_pocket` (`FOR UPDATE`), planejar `uncoveredCents` para todas as transações pendentes **e** todas as faturas em aberto (`computeInvoiceFinancialsInExecutor`), rejeitando fatura já quitada/zerada (`remainingCents <= 0`) e tratando `uncoveredCents === 0` como *no-op*;
     - Validar `assertPocketFreeBalanceAvailable` sobre o `totalNeededCents` agregado (despesas + faturas) **antes** de gravar;
     - Executar `INSERT`/`UPDATE` em `expense_reservations` (com `transactionId` ou `invoiceId`) e revalidar invariante final `Σ(reservas) <= saldo_atual`.
   - Retornar `{ action, processedCount: transactions.length + invoices.length, transactions, invoices }`.

### 4.3 Frontend (`AGT-FE-001`)
1. **`src/web/features/dashboard/dashboard-page.tsx`:**
   - Remover a exclusão `item.itemType !== 'invoice'` em `selectedRadarItems` (linhas `278–284`) e `isChecked` (linha `1032`).
   - Renderizar o `Checkbox` no `leadingSlot` para **todos** os itens do Radar quando `radarSelecting` estiver ativo (despesas e faturas), adicionando **`className="[&>label]:sr-only"`** (paridade exata com `src/web/features/extract/extract-page.tsx:979`).
   - No `onClick` da `ListRow` (linhas `1110–1120`), priorizar `if (radarSelecting) { handleToggleRadarItem(item.id); return; }` antes de `if (isInvoiceItem) { onNavigate?.('/carteira/cartoes'); return; }`. Ajustar `actionLabel` para `'Alternar seleção'` quando `radarSelecting` estiver ativo (inclusive para faturas).
   - Em `handleRadarBatch` (linhas `396–431`), particionar `selectedRadarItems` em `transactionIds` (`item.itemType !== 'invoice'`) e `invoiceIds` (`item.itemType === 'invoice'`), enviando ambos no payload de `batchMutation.mutateAsync`, calculando `count = transactionIds.length + invoiceIds.length` para o toast e resetando a seleção ao concluir.
   - *(Invalidação de cache)* `useBatchTransactionsMutation` (`use-transactions.ts:53–60`) já invalida `['dashboard']`, `['cards']`, `['wallet']`, `['accounts']`, `['transactions']` e `['planning']`, atualizando imediatamente Radar, Wallet de Cartões, Livre para Gastar e Caixinhas.

*(Alternativa avaliada para o rótulo do Checkbox: criar prop `hideLabel?: boolean` em `src/web/components/ui/checkbox.tsx`. Não foi priorizada aqui para evitar acoplar `AGT-UI-001` desnecessariamente, já que `extract-page.tsx:979` já utiliza `className="[&>label]:sr-only"` com aprovação em `axe-core`; se desejado, pode ser padronizado futuramente.)*

---

## 5. Critérios Objetivos de Aceitação

- [x] **Spec atualizada:** `CTR-001` atualizado para incluir `invoiceIds?` e `invoices[]` em `POST /api/v1/transactions/batch`, validado por `python3 scripts/validate-docs.py --strict-approved` e revisado pelo `doc-guardian`.
- [x] **Contrato unitário (`tests/unit/`):** `batchTransactionsSchema` aceita somente `transactionIds`, somente `invoiceIds` e lotes mistos (`1..50` itens únicos no total), rejeita lote vazio (`0` itens), lote `> 50` itens e `action: 'reserve'` sem `billsPocketAccountId`.
- [x] **Integração Postgres ACID (`tests/integration/`):**
  - Reservar lote contendo apenas faturas e lote misto (despesas + faturas): cria/incrementa `expense_reservations` (`invoice_id`), cobre parcialmente reservada apenas pelo `uncoveredCents`, trata 100% reservada como *no-op* e bloqueia com `409 POCKET_INSUFFICIENT_FREE_BALANCE` (`stateMutated: false`) com rollback integral se faltar saldo livre na `bills_pocket`.
  - Quitar lote contendo fatura parcialmente paga, fatura parcialmente reservada e fatura 100% reservada (combinadas com despesa comum): usa conta operacional padrão quando `accountId` omitido (`BR-008`, nunca `emergency_reserve`/`goal_pocket`), registra `invoice_payments` (`full`) pelo `remainingCents`, preserva `paid_at` de itens já pagos, libera reservas automaticamente quando paga por outra conta (ou consome quando paga pela `bills_pocket`, `BR-004`), atualiza fatura para `paid` e faz rollback total em qualquer erro.
  - Reenvio com a mesma `Idempotency-Key` retorna exatamente a resposta original sem duplicar `invoice_payments`, transações ou reservas (`BR-012`).
- [x] **Frontend e UI (`tests/components/features/dashboard-page.test.tsx`):**
  - No modo `Selecionar` do Radar em `/painel`, tanto despesas quanto faturas exibem checkbox **sem texto visível repetido `Selecionar <Nome>`** (mantendo `<label>` `sr-only` acessível) e clicar na linha da fatura alterna seleção em vez de navegar para `/carteira/cartoes`.
  - Selecionar faturas (sozinhas ou com despesas) atualiza contagem e soma na `BatchActionBar` e envia `transactionIds`/`invoiceIds` corretos ao acionar `Reservar` ou `Quitar lote`.
- [x] **E2E e A11y (`tests/e2e/dashboard.spec.ts`):**
  - Fluxo completo em `390×844` (Mobile) e `1920×1080` (Desktop) selecionando fatura + despesa no Radar, reservando em lote e quitando em lote com atualização em tempo real do Radar, Wallet e Livre para Gastar.
  - Zero violações críticas/sérias no `axe-core` WCAG 2.1 AA (incluindo verificação de ausência de `label-content-name-mismatch` e alvos de toque `≥ 44×44px`).
- [x] **4 portões do CI (`GOV-CI-001`) verdes.**

---

## 6. Verificação e Fechamento

- **Branch de entrega:** `feat/cr-014-radar-batch-select-credit-card-invoices`
- **Commits da entrega:**
  - `901eb32` — `docs(cr-014): registrar CR-014 aprovado e atualizar contrato CTR-001 para faturas em lote`
  - `1e4bc85` — `feat(backend): suporta faturas de cartao em POST /api/v1/transactions/batch (CR-014)` (`AGT-BE-001`)
  - `42bfe72` — `feat(painel): habilitar seleção e ações em lote para faturas no Radar (CR-014)` (`AGT-FE-001`)
  - `ac42c93` — `test(e2e): auditar seleção e ações em lote de faturas no Radar (CR-014)` (`AGT-QA-001`)
- **Evidências dos 4 portões do CI (`GOV-CI-001`):**
  1. **Portão 1 — Documentação:** `python3 scripts/validate-docs.py --strict-approved` → **PASS** (`29` documentos canônicos e `59` arquivos Markdown validados).
  2. **Portão 2 — Tipagem e Lint:** `npm run typecheck` (`0` erros) e `npm run lint` (`0` erros/avisos) → **PASS**.
  3. **Portão 3 — Unitários, Componentes e Integração Postgres 16:**
     - `npm run test:unit` → **PASS** (`19` arquivos, `91` testes);
     - `npm run test:components` → **PASS** (`24` arquivos, `132` testes);
     - `npm run test:integration` (PostgreSQL 16 efêmero) → **PASS** (`12` arquivos, `58` testes, incluindo `7` novos cenários ACID em `tests/integration/cr014-batch-credit-card-invoices.test.ts`).
  4. **Portão 4 — Build e E2E Playwright (`390×844` + `1920×1080`):**
     - `npm run build` → **PASS**;
     - `npm run test:e2e` → **PASS** (`159 passed`, `1 skipped` condicional pré-existente, `0 failed`).
- **Parecer `AGT-QA-001`:** **Aprovado** — `0` violações críticas/sérias no `axe-core` WCAG 2.1 AA, `0` `label-content-name-mismatch`, rótulo do checkbox oculto com `sr-only` em paridade com `/extrato`, alvos de toque `≥ 44×44px` no mobile `390×844` e todos os critérios da Seção 5 verificados.
- **Data de fechamento:** `2026-12-29` (`status: verified`).
