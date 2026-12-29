---
doc_id: CR-010
title: Rendimento opcional (% CDI) e escolha atômica de destino do rendimento em Caixinhas de Contas (bills_pocket)
status: verified
normative: false
owner_scope: change-management
change_level: 2
depends_on:
  - GOV-006
  - PRD-002
  - PRD-003
  - DB-001
  - CTR-001
  - UX-002
last_updated: 2026-12-29
---

# Solicitação de Mudança `CR-010` — Rendimento opcional (% CDI) e escolha atômica de destino do rendimento em Caixinhas de Contas (`bills_pocket`)

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** Domínio (`src/domain/**`), API & Persistência (`POST /api/v1/accounts`, `PATCH /api/v1/accounts/:id`, `GET /api/v1/wallet`, `POST /api/v1/accounts/:id/yield`) e UI Mobile iOS PWA (`390×844`) / Desktop (`1920×1080`) na rota `/carteira` (`AccountFormSheet`, `AccountActionsSheet`, `YieldSheet` e card da Caixinha de Contas).
- **Sintoma observado (lacuna funcional atual):**
  1. Na prática bancária brasileira (Nubank, Inter, Mercado Pago, Itaú, etc.), o dinheiro separado em uma **Caixinha de Contas (`bills_pocket`)** frequentemente rende um percentual do CDI (ex.: `100% CDI`) enquanto aguarda o vencimento das despesas/faturas reservadas.
  2. Hoje o Canário 1.0 restringe configuração de `% do CDI`, projeção líquida e a ação **"Lançar rendimento"** exclusivamente a `goal_pocket` e `emergency_reserve`. Em `bills_pocket`, o usuário não consegue configurar `% CDI` (opcional), não vê a ação **"Lançar rendimento"** e, se tentar chamar `POST /api/v1/accounts/:id/yield`, recebe erro `422 VALIDATION_ERROR`.
  3. Além disso, quando uma `bills_pocket` rende, o usuário frequentemente quer decidir no mesmo gesto o que fazer com esse rendimento — mantê-lo disponível na própria caixinha, enviá-lo para outra conta/caixinha (ex.: conta operacional ou reserva de emergência) ou aplicá-lo diretamente na reserva (`ExpenseReservation`) de uma despesa pendente ou fatura ainda não 100% reservada — sem precisar executar múltiplas operações manuais separadas e suscetíveis a inconsistência parcial.
- **Comportamento esperado (`Nível 2` — Evolução `1.1+`):**
  1. Permitir configuração **opcional** de `% do CDI` (`cdiPercentBps`, padrão `null` quando não informado) na criação e edição de `bills_pocket`, mantendo a projeção líquida (`BR-009`, IR conservador `22,5%` por ausência de `target_date`) e o acumulado de rendimentos quando configurado.
  2. Habilitar a ação **"Lançar rendimento"** para `bills_pocket` (nos modos `Valor rendido` e `Saldo no banco`, preservando integralmente a trava `YIELD_BALANCE_BELOW_CURRENT`).
  3. No fluxo de **"Lançar rendimento"** em `bills_pocket`, permitir escolher o **destino do rendimento** em operação **100% atômica** (mesma transação SQL e mesma `Idempotency-Key`):
     - **`keep_in_pocket` (padrão):** manter o rendimento na própria `bills_pocket` (disponível para reservar/sacar);
     - **`transfer`:** registrar o rendimento (`kind = 'yield'`) na `bills_pocket` e transferi-lo atomicamente (`kind = 'transfer'`, duas pernas com mesmo `transfer_group_id`, `BR-003`) para outra conta ou caixinha ativa;
     - **`apply_reservation`:** registrar o rendimento (`kind = 'yield'`) na `bills_pocket` e aplicá-lo atomicamente na reserva (`ExpenseReservation`) de uma despesa pendente ou fatura ainda não 100% reservada, cobrindo até o valor faltante (`min(yieldCents, uncoveredCents)`) e mantendo eventual excedente (`yieldCents - reservedAppliedCents`) disponível na própria `bills_pocket`.

---

## 2. Diagnóstico Atual Comprovado no Código e nas Especificações

### 2.1 Domínio (`src/domain/**`)
1. **[`src/domain/ledger.ts`](../../src/domain/ledger.ts) (linhas 42–44):**
   - `isYieldSupportedRole(role)` retorna `role === 'goal_pocket' || role === 'emergency_reserve'`, excluindo `bills_pocket`.
   - Não existe helper separado para distinguir contas que suportam **rendimento CDI** (`bills_pocket | goal_pocket | emergency_reserve`) de contas que suportam **metas** (`goal_pocket | emergency_reserve`).
2. **[`src/domain/cdi.ts`](../../src/domain/cdi.ts) (linhas 52–159):**
   - `calculateCdiProjection` já aceita `targetAmountCents: null` e `targetDate: null` (aplicando IR conservador `22,5%`, linhas 16–19 e 57–62) — **compatível sem alteração** com `bills_pocket`.
   - `resolveYieldAmountCents` (linhas 121–159) já implementa ambos os modos (`yield_amount` e `bank_balance`) e dispara `YIELD_BALANCE_BELOW_CURRENT` quando `informedBalance < currentBalance` (linhas 131–142) e `VALIDATION_ERROR` quando `diff === 0` (linhas 144–156) — **compatível sem alteração**.
3. **[`src/domain/contracts/wallet.ts`](../../src/domain/contracts/wallet.ts) (linhas 136–145):**
   - `recordYieldSchema` aceita apenas `{ mode, valueCents, date?, notes? }` com `.strict()`, sem campo `destination` para escolha de destino do rendimento em `bills_pocket`.

### 2.2 Banco de Dados e Schema (`src/server/db/schema/**`, `drizzle/**`)
1. **[`src/server/db/schema/accounts.ts`](../../src/server/db/schema/accounts.ts) (linhas 29 e 40–43):**
   - A coluna `cdi_percent_bps` já existe na tabela `accounts` como `integer('cdi_percent_bps')` nullable, com constraint apenas `accounts_cdi_percent_bps_non_negative` (`IS NULL OR >= 0`), sem restrição por `role`.
2. **[`src/server/db/schema/transactions.ts`](../../src/server/db/schema/transactions.ts) (linhas 36, 51, 75–78):**
   - `kind` já possui `'yield'` e `'transfer'`; `transfer_group_id` e constraints de consistência já existem.
3. **[`src/server/db/schema/reservations.ts`](../../src/server/db/schema/reservations.ts) (linhas 39–46):**
   - `expense_reservations` já possui `CHECK ((transaction_id IS NOT NULL) <> (invoice_id IS NOT NULL))`, `UNIQUE (bills_pocket_account_id, transaction_id)` (`uq_res_pocket_tx`) e `UNIQUE (bills_pocket_account_id, invoice_id)` (`uq_res_pocket_invoice`).
4. **Conclusão de schema:** **Nenhuma migração Drizzle (`drizzle/*.sql`) é necessária.**

### 2.3 Backend / Serviços (`src/server/**`)
1. **[`src/server/modules/wallet/service.ts`](../../src/server/modules/wallet/service.ts):**
   - **`buildSingleAccountSummary` (linhas 291–301):** calcula `cdiProjection` apenas quando `isYieldSupportedRole(row.role) && row.cdiPercentBps !== null`. Se `bills_pocket` passar a ser aceito em `isYieldSupportedRole`, a projeção funcionará automaticamente apenas quando `cdiPercentBps !== null`.
   - **`createAccount` (linhas 525–531):** usa `isYieldSupportedRole(input.role)` simultaneamente para:
     - `cdiPercentBps`: aplica default `10_000` (100% CDI) — **ponto crítico:** para `bills_pocket`, `% CDI` é **opcional** (deve persistir `input.cdiPercentBps ?? null`, nunca forçar `10_000`);
     - `targetAmountCents` e `targetDate`: **ponto crítico:** ao expandir `isYieldSupportedRole`, esses campos precisam ficar restritos a `isGoalTargetSupportedRole(input.role)` (`goal_pocket | emergency_reserve`) para não vazar metas em `bills_pocket`.
   - **`updateAccount` (linhas 622–630):** mesmo acoplamento entre `cdiPercentBps` e `targetAmountCents`/`targetDate` via `isYieldSupportedRole(existing.role)` — precisa separar os dois predicados.
   - **`recordAccountYield` (linhas 889–965):**
     - Linha 910 bloqueia qualquer papel fora de `isYieldSupportedRole(account.role)` com mensagem citando apenas Caixinha de Meta ou Reserva de Emergência;
     - Linhas 931–962 inserem apenas 1 registro `transactions (kind = 'yield', direction = 'in')` e retornam `{ accountId, previousBalanceCents, yieldCents, newBalanceCents, transaction }`, sem suporte a destino (`keep_in_pocket` | `transfer` | `apply_reservation`).
2. **[`src/server/modules/planning/service.ts`](../../src/server/modules/planning/service.ts) (linhas 1576–1660):**
   - Já possui padrão maduro de upsert atômico em `expense_reservations` (incrementando `reservedAmountCents` e `version` quando já existe reserva prévia para o par `(billsPocketAccountId, transactionId)` ou inserindo nova linha), que deve servir de referência para o modo `apply_reservation` em `recordAccountYield`.
3. **[`src/server/modules/wrapped/service.ts`](../../src/server/modules/wrapped/service.ts) (linhas 220–222):**
   - A CTE `pockets` filtra explicitamente `a.role IN ('goal_pocket', 'emergency_reserve')`. Portanto, rendimentos mantidos na `bills_pocket` não distorcem "Total guardado em Caixinhas (Meta/Reserva)" na Retrospectiva Mensal; se o usuário optar pelo destino `transfer` enviando o rendimento para uma `goal_pocket` ou `emergency_reserve`, o valor entra lá normalmente como transferência de entrada (`BR-003`).
4. **[`src/server/migration/transform.ts`](../../src/server/migration/transform.ts) (linha 378):**
   - Usa `isYieldSupportedRole(role)` para decidir se importa `yield_rate` do legado; expandir para `bills_pocket` é seguro e coerente com a evolução (preservando eventual taxa do legado se presente).

### 2.4 Frontend (`src/web/features/wallet/**`)
1. **[`src/web/features/wallet/wallet-sheets.tsx`](../../src/web/features/wallet/wallet-sheets.tsx):**
   - **`AccountActionsSheet` (linhas 74 e 152–163):** exibe o botão **"Lançar rendimento"** somente quando `isYieldSupportedRole(account.role)` é `true` (hoje oculto para `bills_pocket`).
   - **`YieldSheet` (linhas 464–623):** aceita apenas `account`, `open`, `onOpenChange`; não recebe a lista de contas ativas nem pendências/faturas descobertas, e envia apenas `{ mode, valueCents, date }`.
   - **`AccountFormSheet` (linhas 896–940 e 1037–1045):**
     - `showCdiFields` (linha 922) checa `role === 'goal_pocket' || role === 'emergency_reserve'`, omitindo o campo `% do CDI` para `bills_pocket`;
     - Linhas 900–904 e 914 inicializam `cdiPercentText` com `'100'` quando nulo — para `bills_pocket`, deve inicializar vazio `''` (indicando opcionalidade) e aceitar campo vazio enviando `cdiPercentBps: null`.
2. **[`src/web/features/wallet/wallet-page.tsx`](../../src/web/features/wallet/wallet-page.tsx):**
   - **Card da Caixinha de Contas (linhas 454–524):** exibe saldo total, `Reservado`, `Livre para sacar`, barra de `% reservado` e botões `Sacar / Transferir`, `Depositar`, `Gerenciar`. Não exibe badge de `% CDI` (quando configurado), nem resumo discreto de rendimento acumulado / projeção líquida, nem atalho direto ou estado atualizado após rendimento.
   - **Instanciação de `YieldSheet` (linhas 789–793):** hoje passa apenas `account`, `open`, `onOpenChange`. Precisará receber contas ativas (`allAccounts`) e fontes de pendências/faturas descobertas (reaproveitando `pendingTxQuery` já carregada na linha 58 e `useCardsQuery` sob demanda quando `yieldSheetOpen && selectedAccount?.role === 'bills_pocket'`).

---

## 3. Especificações Normativas a Atualizar ANTES do Código (`GOV-SCM-001` Nível 2)

Por ser uma **evolução de domínio e contrato (`change_level: 2`)**, os seguintes documentos normativos **devem ser atualizados e aprovados antes de qualquer alteração em `src/**`**:

| `doc_id` | Arquivo | Seções / Unidades a Atualizar | Resumo da Alteração Normativa |
| :--- | :--- | :--- | :--- |
| **`PRD-002`** | [`docs/product/02-domain-and-business-rules.md`](../product/02-domain-and-business-rules.md) | Glossário (`Caixinha de Contas`), Entidade `Account`, `BR-003`, `BR-004`, `BR-009` | - `Account`: incluir suporte opcional a `cdi_percent` em `bills_pocket` (sem metas `target_amount`/`target_date`).<br>- `BR-003`: clarificar que `kind = 'yield'` em `bills_pocket` pode ser acompanhado de transferência atômica (`BR-003`) na mesma operação sem inflar receitas operacionais.<br>- `BR-004`: definir semântica de rendimento em `bills_pocket` (permanece livre para reservar, pode ser transferido atomicamente para outra conta/caixinha ou aplicado atomicamente em `ExpenseReservation` de pendência/fatura descoberta com excedente mantido livre na `bills_pocket`).<br>- `BR-009`: estender suporte a CDI opcional e ação "Lançar Rendimento" (modos valor rendido e saldo no banco, preservando bloqueio `saldo_informado < saldo_atual_no_app`) também para `bills_pocket`, com IR regressivo no fallback conservador `22,5%` (sem prazo). |
| **`PRD-003`** | [`docs/product/03-functional-requirements.md`](../product/03-functional-requirements.md) | `REQ-006`, `REQ-007` (e referência cruzada em `REQ-015` se aplicável) | - `REQ-006`: acrescentar suporte opcional a `% CDI` e ação "Lançar Rendimento" em `bills_pocket` com os 3 destinos atômicos (manter livre, transferir para outra conta/caixinha, aplicar em reserva de despesa/fatura descoberta com excedente livre) e critérios objetivos de aceitação.<br>- `REQ-007`: alinhar redação para explicitar que o mecanismo de CDI automático e "Lançar Rendimento" também se aplica opcionalmente a `bills_pocket` (mantendo metas/cobertura exclusivas de `goal_pocket`/`emergency_reserve`). |
| **`DB-001`** | [`docs/architecture/02-data-model-and-performance.md`](../architecture/02-data-model-and-performance.md) | `DB-TX-001` (Fronteiras de Atomicidade ACID) | - Adicionar item explícito para **Lançamento de rendimento com destino em `bills_pocket` (`BR-003`, `BR-004`, `BR-009`)**: transação SQL única com `idempotency_key`, `SELECT ... FOR UPDATE` em ordem determinística nas contas (e alvo da reserva quando aplicável), criação do `yield` + eventual par de `transfer` (`transfer_group_id`) ou upsert de `expense_reservations` com preservação da invariante `Σ(reservas) <= saldo_atual`. *(Confirmar que `DB-SCH-001` não requer novas tabelas nem colunas).* |
| **`CTR-001`** | [`docs/architecture/03-contracts-and-interfaces.md`](../architecture/03-contracts-and-interfaces.md) | Seção `2.3` (`POST /api/v1/accounts/:id/yield`) | - Documentar campo opcional `destination` no payload de `POST /api/v1/accounts/:id/yield` (`keep_in_pocket` [padrão] \| `transfer` com `destinationAccountId` \| `apply_reservation` com `transactionId` XOR `invoiceId`), restrição por papel (`bills_pocket`), e campos adicionais opcionais/estruturados na resposta (`destinationType`, `transfer`, `reservation`, `unallocatedRemainderCents`, `pocketFreeBalanceCents`). |
| **`UX-002`** | [`docs/design/03-screens-and-interaction-specs.md`](../design/03-screens-and-interaction-specs.md) | `UX-SCR-003` (Carteira `/carteira`) | - Documentar na *Caixinha de Contas*: exibição opcional de `% CDI` / rendimento acumulado, campo `% do CDI (opcional)` no formulário da conta, ação `Lançar rendimento` e o seletor de destino do rendimento na folha (manter na caixinha, enviar para outra conta/caixinha, aplicar em reserva de pendência/fatura descoberta com estado vazio explícito quando não houver pendência descoberta). |

> **Nota de governança:** `docs/INDEX.md` não precisa de nova linha (todos os 5 documentos já estão indexados), apenas atualização de `last_updated` em cada spec editada e validação com `python3 scripts/validate-docs.py --strict-approved` + revisão `doc-guardian` (`AGT-GOV-001`).

---

## 4. Análise de Impacto, Riscos e Casos de Borda

### 4.1 Classificação e Papéis Envolvidos
- **Nível da mudança (`GOV-SCM-001`):** **Nível 2 (Evolução `1.1+`)** — evolui regras de negócio (`BR-003`, `BR-004`, `BR-009`), requisitos (`REQ-006`, `REQ-007`), fronteira transacional (`DB-TX-001`), contrato público de API (`CTR-001`) e especificação de tela (`UX-002`). **Não** é Nível 3 (não altera stack, provedor, schema de banco nem fronteiras modulares/ADRs).
- **Papéis da Onda 3 envolvidos:**
  - **Pré-requisito normativo:** atualização das 5 specs da Seção 3 + validação `AGT-GOV-001` (`doc-guardian`);
  - **`AGT-BE-001` (`backend-domain-engineer`):** `src/domain/ledger.ts`, `src/domain/contracts/wallet.ts`, `src/server/modules/wallet/service.ts` e testes unitários/integração Postgres;
  - **`AGT-FE-001` (`frontend-pwa-engineer`):** `src/web/features/wallet/wallet-page.tsx`, `src/web/features/wallet/wallet-sheets.tsx`, `src/web/lib/api-client.ts` (tipos inferidos automaticamente via Hono RPC) e testes de componente;
  - **`AGT-QA-001` (`qa-and-ui-auditor`):** testes E2E Playwright (`390×844` e `1920×1080`), mocks E2E (`tests/e2e/helpers/slice1-mock.ts`), `axe-core` WCAG 2.1 AA e verificação dos 4 portões do CI (`GOV-CI-001`).
  - *(Fora de escopo: `AGT-UI-001` — nenhum token em `tokens.css` nem novo componente primitivo em `src/web/components/ui/**` é necessário; tudo usa `SegmentedControl`, `Select`, `MoneyInput`, `TextInput`, `Badge`, `Button`, `Sheet` existentes).*

### 4.2 Casos de Borda Críticos (Obrigatórios no Backend e Frontend)

1. **Idempotência ponta a ponta (`BR-012`):**
   - Toda a execução (`yield` + eventual `transfer` de 2 pernas ou upsert de `expense_reservations`) roda dentro de um **único** `executeIdempotentTransaction` com `operationType: 'accounts.yield'`.
   - Retentativas com a mesma `Idempotency-Key` retornam exatamente o mesmo HTTP `201` e payload gravado em `idempotency_keys`, sem duplicar o rendimento, sem duplicar transferências e sem somar a reserva duas vezes.
   - Qualquer falha de validação ou invariante (ex.: `YIELD_BALANCE_BELOW_CURRENT`, conta destino arquivada, pendência já 100% reservada) lança `AppError(..., stateMutated: false)` provocando rollback completo — nada é gravado em `transactions`, `expense_reservations` nem `idempotency_keys`.

2. **Invariante de saldo livre da `bills_pocket` (`BR-004`):**
   - **Caso `keep_in_pocket`:** `newBalanceCents = previousBalanceCents + yieldCents`; `reservedTotalCents` inalterado; `pocketFreeBalanceCents` aumenta exatamente em `yieldCents`.
   - **Caso `transfer`:**
     - Lock determinístico `lockAccountsForUpdate(tx, userId, [accountId, destinationAccountId])` para evitar deadlocks concorrentes;
     - Rejeita `destinationAccountId === accountId` (`422 VALIDATION_ERROR`) e rejeita conta destino inexistente, de outro usuário ou arquivada (`422 VALIDATION_ERROR`);
     - Insere `yield` (`direction = 'in'`, `amountCents = yieldCents`) na `bills_pocket`;
     - Valida `assertPocketCanCoverDebit(tx, userId, account, yieldCents, 'transferir rendimento da caixinha')` **após** o crédito do rendimento:
       - Se a caixinha estava saudável (`previousBalanceCents >= totalReservedCents`), mesmo com `freeBalanceCents === 0` (100% reservada), o saldo após o `yield` é `previousBalanceCents + yieldCents >= totalReservedCents + yieldCents`, portanto a transferência do rendimento **é permitida** e devolve o saldo líquido da caixinha exatamente a `previousBalanceCents`, preservando 100% das reservas;
       - Se por algum estado anômalo `previousBalanceCents < totalReservedCents`, o guard bloqueia com `409 POCKET_INSUFFICIENT_FREE_BALANCE` (`stateMutated: false`), protegendo a invariante `BR-004`;
     - Insere as 2 pernas atômicas (`kind = 'transfer'`, `direction = 'out'` na `bills_pocket`, `direction = 'in'` na `destinationAccount`, mesmo `transferGroupId`). Saldo final líquido da `bills_pocket` = `previousBalanceCents`; saldo da conta destino aumenta em `yieldCents`.
     - **Impacto no *Livre para Gastar* (`BR-005`):** se o destino for conta `operational`, a transferência aumenta o saldo operacional e, consequentemente, o *Livre para Gastar*, sem inflar receitas mensais (`BR-003`). Se for `goal_pocket` ou `emergency_reserve`, não altera o *Livre para Gastar* e compõe o aporte da caixinha destino.
   - **Caso `apply_reservation`:**
     - Lock na `bills_pocket` (`SELECT ... FOR UPDATE`) e lock no alvo (`transactions` ou `credit_card_invoices`, `SELECT ... FOR UPDATE`);
     - Se alvo for despesa (`transactionId`): exige `kind === 'expense'` e `status === 'pending'`; calcula `uncoveredCents = Math.max(0, targetTx.amountCents - currentReservedOnTx)`;
     - Se alvo for fatura (`invoiceId`): calcula `financials = computeInvoiceFinancialsInExecutor(...)`, exige `financials.remainingCents > 0`; calcula `uncoveredCents = Math.max(0, financials.remainingCents - currentReservedOnInvoice)`;
     - **Validação quando não houver parcela descoberta (`uncoveredCents <= 0`):** bloqueia com `422 VALIDATION_ERROR` (`stateMutated: false`), informando que a despesa/fatura selecionada já está 100% reservada ou quitada — **nenhum rendimento é gravado**;
     - **Cálculo de aplicação e excedente:**
       - `reservedAppliedCents = Math.min(yieldCents, uncoveredCents)`;
       - `unallocatedRemainderCents = yieldCents - reservedAppliedCents`;
       - Grava o lançamento `kind = 'yield'` de `yieldCents` na `bills_pocket`;
       - Valida `assertPocketFreeBalanceAvailable` para `reservedAppliedCents` (sobre o saldo já acrescido de `yieldCents`);
       - Executa **upsert atômico** em `expense_reservations`:
         - Se já existe reserva desta `bills_pocket` para este `transactionId`/`invoiceId` (chaves `uq_res_pocket_tx` / `uq_res_pocket_invoice`), faz `UPDATE` somando `reservedAppliedCents` e incrementando `version + 1`;
         - Caso contrário, faz `INSERT` com `reservedAmountCents = reservedAppliedCents`;
       - O excedente (`unallocatedRemainderCents > 0`, quando `yieldCents > uncoveredCents`) permanece automaticamente no saldo livre (*disponível para reservar*) da `bills_pocket`.

3. **Modo `"Saldo atual no banco"` combinado com destino `transfer`:**
   - Atenção conceitual importante na UX: no modo `Saldo no banco`, o rendimento é calculado como `yieldCents = informedBankBalance - currentBalanceCents` (com trava `YIELD_BALANCE_BELOW_CURRENT` se `< currentBalanceCents` e `VALIDATION_ERROR` se `=== currentBalanceCents`).
   - Se o usuário escolher destino **`transfer`**, o saldo final da `bills_pocket` no app volta a `previousBalanceCents` (pois o rendimento entrou e saiu para a conta destino). A UI deve explicitar claramente no resumo pré-confirmação: *"Rendimento de +R$ X registrado na Caixinha e transferido para [Conta Destino]"* para evitar confusão com o saldo exibido no banco.

4. **Restrição de `destination` em `goal_pocket` / `emergency_reserve`:**
   - `goal_pocket` e `emergency_reserve` continuam aceitando `POST /api/v1/accounts/:id/yield` sem `destination` (ou com `{ type: 'keep_in_pocket' }`).
   - Enviar `destination.type === 'transfer'` ou `'apply_reservation'` para `goal_pocket` ou `emergency_reserve` deve retornar `422 VALIDATION_ERROR` (`stateMutated: false`).

5. **Validação quando não houver pendência descoberta (UI + Backend):**
   - Na UI (`YieldSheet` para `bills_pocket`):
     - Lista elegível para `apply_reservation` = despesas pendentes (`kind === 'expense'`, `status === 'pending'`, `amountCents - reservedAmountCents > 0`) + faturas em aberto com `id !== null && remainingCents > 0 && uncoveredCents > 0`.
     - Quando essa lista estiver vazia e o usuário selecionar **"Aplicar em reserva"**, a folha exibe mensagem inline clara (*"Nenhuma despesa pendente ou fatura descoberta disponível para reservar."*) e desabilita o botão `Registrar`, mantendo disponíveis as opções **"Manter na caixinha"** e **"Enviar para outra conta"**.
     - Quando o rendimento calculado exceder o valor faltante (`calculatedYieldCents > selectedTarget.uncoveredCents`), exibir resumo transparente antes da confirmação: quanto será reservado (`R$ A`) e quanto ficará disponível na caixinha (`R$ B`).
   - **Nota sobre paginação de pendências:** `WalletPage` usa `useTransactionsInfiniteQuery({ status: 'pending', limit: 50 })`. Caso existam mais páginas ou para garantir lista completa de faturas abertas, verificar `useCardsQuery({ enabled: yieldSheetOpen && selectedAccount?.role === 'bills_pocket' })` (que retorna `currentInvoice` com `id`, `remainingCents`, `reservedCents`, `uncoveredCents`, `coverageStatus`). Se o cartão ainda não materializou `credit_card_invoices` (`currentInvoice.id === null`), não pode receber reserva e deve ser filtrado fora da lista elegível.

6. **Separação de `% CDI` opcional vs Metas em `bills_pocket`:**
   - `bills_pocket` nova criada sem informar `% CDI` persiste `cdiPercentBps = null` (diferente de `goal_pocket`/`emergency_reserve` que mantêm default `10_000` = `100%`).
   - Editar `bills_pocket` permite definir `% CDI` (ex.: `100%`) ou limpar para vazio (`null`), mantendo `targetAmountCents = null`, `targetDate = null`, `targetMonths = null`.
   - Mesmo com `cdiPercentBps === null`, `bills_pocket` **pode** acionar "Lançar rendimento" (pois rendimento real é sempre lançamento manual, `BR-009`).

7. **Offline (`CTR-OFF-001`) e Acessibilidade (`DS-A11Y-001`):**
   - `POST /api/v1/accounts/:id/yield` permanece *online-only* (fora da fila `OutboxMutation`), preservando integridade de validação em tempo real contra saldo atual e reservas.
   - Novos controles no `YieldSheet` (seletor de destino, seletor de conta destino ou pendência/fatura) devem usar exclusivamente primitivos de `src/web/components/ui/` (`SegmentedControl`, `Select`, `MoneyInput`), com `htmlFor`/`id`, `tabular-nums` e `whitespace-nowrap` em todo bloco monetário (`Falta R$ X`, `R$ A de R$ B`, `Reservado: R$ A`, `Excedente: R$ B` — proibida quebra de linha separando `R$` dos dígitos em `390px`), fonte `≥ 16px` em inputs (prevenção de auto-zoom iOS, `CR-005`) e zero violações `axe-core`.

### 4.3 Riscos de Regressão
- **Regressão em `goal_pocket` / `emergency_reserve`:** quebrar default `100% CDI`, campos de meta (`targetAmountCents`, `targetDate`, `targetMonths`) ou fluxo simples de `YieldSheet`. Mitigação: manter `destination` opcional no schema (default `keep_in_pocket`), separar `isGoalTargetSupportedRole` de `isYieldSupportedRole` e manter testes existentes de `goal_pocket`/`emergency_reserve` passando integralmente.
- **Regressão em `bills_pocket` sem CDI:** forçar exibição de projeção `R$ 0,00` ou `100% CDI` indesejado em caixinhas de contas já existentes no banco (`cdiPercentBps = null`). Mitigação: renderizar badge/projeção na `bills_pocket` apenas quando `cdiPercentBps !== null` (e rendimento acumulado quando `totalYieldCents > 0`).
- **Duplicação ou estouro de reserva:** tentar `INSERT` em `expense_reservations` quando já existe reserva parcial da mesma caixinha causaria violação da constraint `uq_res_pocket_tx`/`uq_res_pocket_invoice`. Mitigação: upsert explícito dentro da transação + testes de integração cobrindo reserva nova, incremento de reserva parcial existente e excedente mantido livre.

---

## 5. Proposta Técnica Detalhada

### 5.1 Camada de Domínio (`src/domain/**`)
1. **[`src/domain/ledger.ts`](../../src/domain/ledger.ts):**
   - Atualizar `isYieldSupportedRole(role)` para retornar `role === 'bills_pocket' || role === 'goal_pocket' || role === 'emergency_reserve'`.
   - Adicionar `isGoalTargetSupportedRole(role)` retornando `role === 'goal_pocket' || role === 'emergency_reserve'`.
2. **[`src/domain/contracts/wallet.ts`](../../src/domain/contracts/wallet.ts):**
   - Definir `yieldDestinationSchema` como discriminated union estrita:
     ```ts
     export const yieldDestinationSchema = z.discriminatedUnion('type', [
       z.object({ type: z.literal('keep_in_pocket') }).strict(),
       z
         .object({
           type: z.literal('transfer'),
           destinationAccountId: z.string().uuid('Conta de destino invalida.'),
         })
         .strict(),
       z
         .object({
           type: z.literal('apply_reservation'),
           transactionId: z.string().uuid('Lancamento alvo invalido.').optional(),
           invoiceId: z.string().uuid('Fatura alvo invalida.').optional(),
         })
         .strict()
         .refine(
           (val) => (val.transactionId !== undefined) !== (val.invoiceId !== undefined),
           {
             path: ['transactionId'],
             message: 'Informe exatamente um lancamento (transactionId) ou uma fatura (invoiceId).',
           },
         ),
     ]);
     ```
   - Estender `recordYieldSchema` com `destination: yieldDestinationSchema.optional()`.

### 5.2 Camada de Backend (`src/server/modules/wallet/service.ts`)
1. **`createAccount` e `updateAccount`:**
   - `cdiPercentBps`:
     - Em `createAccount`: se `isGoalTargetSupportedRole(input.role)`, mantém `input.cdiPercentBps ?? 10_000`; se `input.role === 'bills_pocket'`, usa `input.cdiPercentBps ?? null`; se `operational`, `null`.
     - Em `updateAccount`: permite atualizar `cdiPercentBps` (incluindo `null`) sempre que `isYieldSupportedRole(existing.role)`.
   - `targetAmountCents` e `targetDate`: passam a usar `isGoalTargetSupportedRole(...)` em vez de `isYieldSupportedRole(...)`.
2. **`recordAccountYield` (transação SQL única com `Idempotency-Key`):**
   - Normaliza `destination = input.destination ?? { type: 'keep_in_pocket' }`.
   - Se `destination.type === 'transfer'`:
     - Valida `destination.destinationAccountId !== accountId` antes do lock;
     - Lock ordenado com `lockAccountsForUpdate(tx, userId, [accountId, destination.destinationAccountId])`.
   - Caso contrário, `lockAccountForUpdate(tx, userId, accountId, 'accountId')`.
   - Valida `isYieldSupportedRole(account.role)` e `account.archivedAt === null`.
   - Se `account.role !== 'bills_pocket' && destination.type !== 'keep_in_pocket'`, lança `VALIDATION_ERROR` (`stateMutated: false`).
   - Calcula `previousBalanceCents` e `yieldCents = resolveYieldAmountCents(...)` (preservando `YIELD_BALANCE_BELOW_CURRENT`).
   - **Antes de gravar o `yield`**, executa todas as pré-validações do destino (`transfer`: conta destino ativa; `apply_reservation`: alvo existente com lock `FOR UPDATE`, pendente/em aberto e `uncoveredCents > 0`) para falhar cedo e limpo.
   - Insere a transação `kind = 'yield'`, `direction = 'in'`, `amountCents = yieldCents` na conta.
   - Executa o efeito do destino:
     - `keep_in_pocket`: nenhuma escrita adicional; `newBalanceCents = previousBalanceCents + yieldCents`.
     - `transfer`: chama `assertPocketCanCoverDebit(tx, userId, account, yieldCents, 'transferir rendimento da caixinha')`; insere as 2 pernas atômicas (`kind = 'transfer'`, mesmo `transferGroupId`); `newBalanceCents = previousBalanceCents`.
     - `apply_reservation`: calcula `reservedAppliedCents = Math.min(yieldCents, uncoveredCents)` e `unallocatedRemainderCents = yieldCents - reservedAppliedCents`; valida `assertPocketFreeBalanceAvailable` sobre o saldo pós-yield; faz upsert em `expense_reservations`; `newBalanceCents = previousBalanceCents + yieldCents`.
   - Retorna `RecordYieldResponse` retrocompatível (mantendo todos os campos atuais e acrescentando os campos opcionais/nulos):
     ```ts
     export interface RecordYieldResponse {
       accountId: string;
       previousBalanceCents: number;
       yieldCents: number;
       newBalanceCents: number;
       transaction: TransactionDto;
       destinationType: 'keep_in_pocket' | 'transfer' | 'apply_reservation';
       pocketFreeBalanceCents: number | null;
       transfer: {
         transferGroupId: string;
         destinationAccountId: string;
         outTransaction: TransactionDto;
         inTransaction: TransactionDto;
       } | null;
       reservation: {
         reservation: ReservationDto;
         appliedCents: number;
         unallocatedRemainderCents: number;
         targetCoverageStatus: CoverageStatus;
         targetReservedTotalCents: number;
       } | null;
     }
     ```

### 5.3 Camada de Frontend (`src/web/features/wallet/**`)
1. **`AccountFormSheet` (`wallet-sheets.tsx`):**
   - Exibir campo `% do CDI` também para `bills_pocket`, com rótulo `% do CDI (opcional)` e placeholder `Ex.: 100 (deixe vazio se não render)` quando `role === 'bills_pocket'`.
   - Ao criar/editar `bills_pocket` sem `cdiPercentBps`, iniciar `cdiPercentText` como `''` e enviar `cdiPercentBps: null` se o campo ficar vazio (e `Math.round(parsed * 100)` quando preenchido com número válido `>= 0`).
   - Manter campos de meta ocultos para `bills_pocket`.
2. **`AccountActionsSheet` (`wallet-sheets.tsx`):**
   - Com `isYieldSupportedRole` incluindo `bills_pocket`, o botão **"Lançar rendimento"** passa a aparecer automaticamente para `bills_pocket` (junto a `Aportar`, `Resgatar`, `Editar detalhes`, `Excluir ou arquivar`).
3. **`WalletPage` (`wallet-page.tsx`):**
   - No card da `bills_pocket`:
     - Exibir badge `{formatCdiPercent(billsPocket.cdiPercentBps)}` ao lado do nome quando `cdiPercentBps !== null` e remover o subtítulo redundante `"Dinheiro separado para contas futuras"` (`DS-PRIN-001`, zero prosa desnecessária);
     - Quando `cdiProjection !== null` ou `totalYieldCents > 0`, exibir linha compacta com `Rendimento acumulado` (`+R$ X`) e/ou `Projeção líquida (12m)` (`+R$ Y`);
     - Oferecer atalho **"Lançar rendimento"** na barra de ações do card (ou manter acesso direto + `Gerenciar` → `Lançar rendimento`).
   - Passar `accounts={allAccounts}`, `uncoveredPendingBills` (derivado de `pendingTxQuery`) e `uncoveredInvoices` (derivado de `useCardsQuery({ enabled: yieldSheetOpen && selectedAccount?.role === 'bills_pocket' })`) para `YieldSheet`.
4. **`YieldSheet` (`wallet-sheets.tsx`):**
   - Para `goal_pocket` e `emergency_reserve`: comportamento e layout 100% preservados.
   - Para `bills_pocket`:
     - Exibir seletor limpo **"Destino do rendimento"** (sem parágrafos explicativos nem códigos técnicos, fiel a `DS-PRIN-001`) com as 3 opções:
       1. `Manter na caixinha` (`keep_in_pocket`, padrão);
       2. `Enviar para outra conta` (`transfer`) → exibe `Select` de conta destino (todas as contas ativas exceto a própria `bills_pocket`, com estado vazio caso não exista outra conta ativa);
       3. `Aplicar em reserva` (`apply_reservation`) → exibe `Select` unificado de despesas pendentes e faturas descobertas (mostrando descrição/fatura, vencimento e `Falta R$ X`).
     - Quando `apply_reservation` estiver selecionado e não houver nenhuma pendência/fatura descoberta, exibir aviso claro e desabilitar `Registrar`.
     - Quando `calculatedYieldCents > 0`, exibir resumo pré-confirmação coerente com o destino (incluindo divisão *"Reservado: R$ A · Excedente livre na caixinha: R$ B"* quando houver excedente em `apply_reservation`).
     - Toast de sucesso contextualizado ao destino executado (ex.: valor aplicado na reserva + eventual excedente livre, ou conta destino da transferência).

---

## 6. Critérios Objetivos de Aceitação

### 6.1 Governança e Specs (`Nível 2`)
- [x] `PRD-002` (`BR-003`, `BR-004`, `BR-009`), `PRD-003` (`REQ-006`, `REQ-007`), `DB-001` (`DB-TX-001`), `CTR-001` e `UX-002` atualizados e aprovados antes do código, com `python3 scripts/validate-docs.py --strict-approved` verde e parecer favorável do `doc-guardian` (`AGT-GOV-001`).

### 6.2 Domínio e Backend (Testes Unitários e Integração Postgres)
- [x] Criar e editar `bills_pocket` aceita `cdiPercentBps` opcional (`null` por padrão, configurável para `>= 0` e limpável de volta para `null`), calculando `cdiProjection` (IR `22,5%`) quando preenchido e mantendo `targetAmountCents`/`targetDate`/`targetMonths` bloqueados em `null`.
- [x] `POST /api/v1/accounts/:id/yield` em `bills_pocket` funciona nos modos `yield_amount` e `bank_balance`, preservando o bloqueio `422 YIELD_BALANCE_BELOW_CURRENT` (`stateMutated: false`) quando `bank_balance < saldo_atual` e `422 VALIDATION_ERROR` quando `bank_balance === saldo_atual`.
- [x] Destino `keep_in_pocket` (ou omitido) registra `kind = 'yield'` e incrementa integralmente `currentBalanceCents` e `freeBalanceCents` da `bills_pocket`.
- [x] Destino `transfer` registra `kind = 'yield'` na `bills_pocket` + transferência atômica `BR-003` (2 pernas com `transfer_group_id`) na mesma transação SQL, funcionando inclusive quando a `bills_pocket` estava 100% reservada (`freeBalanceCents === 0`), preservando `Σ(reservas) <= saldo_atual` e bloqueando destino igual à origem ou arquivado (`stateMutated: false`).
- [x] Destino `apply_reservation` (para despesa pendente e para fatura em aberto):
  - Cria nova `ExpenseReservation` ou incrementa reserva parcial existente atomicamente;
  - Quando `yieldCents > uncoveredCents`, aplica exatamente `uncoveredCents` (levando o alvo a `reserved` / 100%) e mantém o excedente (`yieldCents - uncoveredCents`) no `freeBalanceCents` da `bills_pocket`;
  - Quando o alvo já está 100% reservado ou quitado, rejeita com `422 VALIDATION_ERROR` (`stateMutated: false`) sem gravar rendimento nem alterar reservas.
- [x] Enviar `destination.type !== 'keep_in_pocket'` para `goal_pocket` ou `emergency_reserve` retorna `422 VALIDATION_ERROR` (`stateMutated: false`).
- [x] Reenvio com a mesma `Idempotency-Key` em qualquer um dos 3 destinos devolve exatamente a mesma resposta sem duplicar `yield`, `transfer` ou incremento de reserva.

### 6.3 Frontend, UX/UI, Acessibilidade e CI
- [x] Em `390×844` (Mobile) e `1920×1080` (Desktop), `AccountFormSheet` permite configurar `% do CDI (opcional)` em `bills_pocket` sem exibir campos de meta; card da `bills_pocket` exibe `% CDI` e métricas de rendimento apenas quando aplicável.
- [x] `YieldSheet` em `bills_pocket` permite alternar `Valor rendido` / `Saldo no banco` (com trava inline `YIELD_BALANCE_BELOW_CURRENT`) e escolher entre os 3 destinos, exibindo divisão de excedente em `apply_reservation` e estado vazio claro (botão `Registrar` desabilitado) quando não houver pendência/fatura descoberta.
- [x] `YieldSheet` em `goal_pocket` e `emergency_reserve` mantém comportamento intacto sem seletor de destino.
- [x] Testes unitários, de componente, de integração Postgres e E2E Playwright (`390×844` e `1920×1080`) cobrindo os 3 destinos + casos de borda verdes, com 4 portões do CI (`GOV-CI-001`) verdes e zero violações `axe-core` WCAG 2.1 AA.

---

## 7. Verificação e Fechamento

- **Branch:** `feat/cr-010-bills-pocket-cdi-yield-and-destination`
- **Commits da entrega (sem migração Drizzle, sem alteração em `src/web/components/ui/**`):**
  1. `8fcfb48` — `docs(cr): registra CR-010 aprovado e atualiza specs normativas para rendimento e destino em bills_pocket`
  2. `4a39f71` (`AGT-BE-001`) — `feat(wallet): implementa rendimento CDI opcional e destino atomico em bills_pocket (CR-010)`
  3. `e70b095` (`AGT-FE-001`) — `feat(wallet): suporta CDI opcional e destino atômico de rendimento na Caixinha de Contas (CR-010)`
  4. `ae3310c` (`AGT-FE-001`, ciclo de correção 1/2) — `fix(wallet): usa espaço não-quebrável entre R$ e dígitos nos rótulos de YieldSheet (QA-CR010-001)`
  5. `c559896` (`AGT-QA-001`) — `test(e2e): adiciona cobertura Playwright e WCAG 2.1 AA para rendimento e destino em bills_pocket (CR-010)`
- **Validação dos 4 Portões do CI (`GOV-CI-001`):**
  - `python3 scripts/validate-docs.py --strict-approved`: **PASS** (29 documentos canônicos, 55 `.md`)
  - `npm run typecheck`: **PASS** (0 erros)
  - `npm run lint`: **PASS** (0 erros / 0 warnings)
  - `npm run test:unit`: **PASS** (19 arquivos, 89/89 testes)
  - `npm run test:components`: **PASS** (23 arquivos, 116/116 testes)
  - `npm run test:integration` (PostgreSQL 16): **PASS** (11 arquivos, 49/49 testes — 6/6 novos cenários em `cr010-bills-pocket-yield-and-destination.test.ts`)
  - `npm run build`: **PASS** (SSR Worker + Client SPA)
  - `npm run test:e2e` (Playwright `iphone-390` + `desktop-1920`): **PASS** (143 passed, 1 skipped pré-existente, 0 failed; 0 violações `axe-core` WCAG 2.1 AA)
- **Parecer Independente (`AGT-QA-001`):** **Aprovado** (após correção verificada do defeito mobile `QA-CR010-001`).
- **Status final:** `verified` (2026-12-29), pronta para `git push` manual e abertura de PR para `main`.
