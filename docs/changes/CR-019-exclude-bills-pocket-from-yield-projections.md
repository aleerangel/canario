---
doc_id: CR-019
title: Excluir Caixinha de Contas (bills_pocket) das projeções de rendimento da carteira
status: verified
normative: false
owner_scope: change-management
change_level: 2
depends_on:
  - GOV-006
  - PRD-002
  - PRD-003
  - UX-002
  - CTR-001
last_updated: 2026-12-30
---

# Solicitação de Mudança `CR-019` — Excluir Caixinha de Contas (`bills_pocket`) das projeções de rendimento da carteira

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** Domínio ([`src/domain/ledger.ts`](../../src/domain/ledger.ts), [`src/domain/cdi.ts`](../../src/domain/cdi.ts)), API somente-leitura (`GET /api/v1/wallet` em [`src/server/modules/wallet/service.ts`](../../src/server/modules/wallet/service.ts)) e UI Mobile iOS PWA (`390×844`) / Desktop (`1920×1080`) na rota `/carteira` ([`src/web/features/wallet/wallet-yields-card.tsx`](../../src/web/features/wallet/wallet-yields-card.tsx) e [`src/web/features/wallet/wallet-page.tsx`](../../src/web/features/wallet/wallet-page.tsx)).
- **Sintoma observado:**
  1. A **Caixinha de Contas (`bills_pocket`)** concentra dinheiro volátil de curto prazo destinado ao pagamento de despesas pendentes e faturas do mês corrente. Seu saldo sobe no início do mês (reservas) e é consumido ao longo das semanas seguintes.
  2. Quando o usuário configura `% do CDI` na `bills_pocket` (recurso opcional introduzido no `CR-010`), o sistema calcula hoje uma projeção de rendimento líquido de curto e longo prazo (mensal e 12 meses) sobre o saldo instantâneo dessa caixinha e **soma esse valor nas projeções consolidadas do card `Rendimentos da carteira`** (introduzido no `CR-016`), além de exibir `Projeção líquida (12m)` no card individual da `bills_pocket`.
  3. Como resultado, a **projeção de rendimento da carteira fica artificialmente inflada** por um capital transitório que será gasto no curto prazo e não permanecerá aplicado por 12 meses.
- **Comportamento esperado (`Nível 2` — Evolução de regra de domínio/contrato):**
  1. A `bills_pocket` **não deve compor a projeção de rendimento em 12 meses** (e, pela recomendação da Seção 4, tampouco a projeção mensal) da carteira.
  2. O **rendimento realizado** (`kind = 'yield'`, `status = 'paid'`) lançado na `bills_pocket` **continua compondo normalmente** os totais realizados do mês e do ano e permanecendo visível na decomposição por caixinha do card `Rendimentos da carteira`.
  3. O suporte opcional a `% do CDI` (como referência/badge na conta) e o fluxo manual de **"Lançar rendimento"** com os 3 destinos atômicos em `bills_pocket` (`keep_in_pocket`, `transfer`, `apply_reservation`, `CR-010`) permanecem **100% preservados**.

---

## 2. Diagnóstico Exato no Código Atual

### 2.1 Domínio (`src/domain/**`)
1. **[`src/domain/ledger.ts`](../../src/domain/ledger.ts) (linhas 42–48):**
   - `isYieldSupportedRole(role)` retorna `true` para `bills_pocket`, `goal_pocket` e `emergency_reserve` (linhas 42–44).
   - `isGoalTargetSupportedRole(role)` retorna `true` apenas para `goal_pocket` e `emergency_reserve` (linhas 46–48).
   - **Causa-raiz estrutural:** o domínio reutiliza o mesmo predicado `isYieldSupportedRole` tanto para *permitir lançamento de rendimento manual e `% CDI` opcional* quanto para *elegibilidade a projeção de rendimento CDI*. Não há separação semântica entre **suportar rendimento realizado** e **ser elegível a projeção de longo/médio prazo**.
2. **[`src/domain/cdi.ts`](../../src/domain/cdi.ts) (linhas 245–340):**
   - **Realizado (linhas 249–266):** `buildWalletYieldOverview` soma todos os itens de `input.realizedByAccount` com `monthCents > 0 || yearCents > 0`, sem filtro por `accountRole`. Portanto, `bills_pocket` já entra corretamente em `realized.monthCents`, `realized.yearCents` e `realized.byAccount`.
   - **Projetado (linhas 283–330):** o loop sobre `input.accounts` filtra usando `!isYieldSupportedRole(account.accountRole)` (linha 286). Como `bills_pocket` passa nesse filtro, qualquer `bills_pocket` ativa com `cdiProjection !== null` e `currentBalanceCents > 0` é somada em:
     - `projectedNextMonthCents += projectedNextMonthYieldCents` (linha 315);
     - `projectedNext12MonthsCents += projected12MonthsYieldCents` (linha 316);
     - `eligibleBalanceCents += Math.max(0, currentBalanceCents)` (linha 317);
     - `projectedAccounts.push(...)` (linhas 319–329), inflando também `eligibleAccountsCount` (linha 353).
3. **[`src/domain/contracts/wallet.ts`](../../src/domain/contracts/wallet.ts) (linhas 38–57 e 290–319):**
   - `accountSummarySchema` já tipa `cdiProjection: cdiProjectionSchema.nullable()` (linha 52).
   - `walletYieldOverviewSchema` já tipa `projected.byAccount` como array de `walletProjectedYieldAccountSchema` (linha 317). **Não há quebra estrutural de schema JSON** ao excluir `bills_pocket` das projeções.

### 2.2 Backend / API (`src/server/modules/wallet/service.ts`)
1. **`buildSingleAccountSummary` ([`src/server/modules/wallet/service.ts`](../../src/server/modules/wallet/service.ts), linhas 313–323):**
   - Calcula `cdiProjection` sempre que `isYieldSupportedRole(row.role) && row.cdiPercentBps !== null`, gerando `projectedNextMonthYieldCents` e `projected12MonthsYieldCents` (com IR fallback `22,5%`) também para `bills_pocket`.
2. **`getWalletOverview` ([`src/server/modules/wallet/service.ts`](../../src/server/modules/wallet/service.ts), linhas 591–613 e 681–700):**
   - `realizedYieldRows` (linhas 591–613) agrega `transactions` com `status = 'paid'` e `kind = 'yield'` no ano/mês corrente em `America/Sao_Paulo` para qualquer papel de conta (incluindo `bills_pocket` e contas arquivadas).
   - `buildWalletYieldOverview` (linhas 681–700) recebe `accountSummaries` completos e, por herdar `cdiProjection` da `bills_pocket`, devolve `yields.projected.nextMonthCents`, `yields.projected.next12MonthsCents`, `eligibleAccountsCount`, `eligibleBalanceCents` e `yields.projected.byAccount` inflados pela `bills_pocket`.
3. **Pontos preservados (não afetados):**
   - `createAccount` (linhas 756–760), `updateAccount` (linha 857) e `recordAccountYield` (linha 1197) usam `isYieldSupportedRole` para permitir `% CDI` opcional e lançamento manual de rendimento com os 3 destinos em `bills_pocket` — devem permanecer intactos.

### 2.3 Frontend / UI de `/carteira` (`src/web/features/wallet/**`)
1. **Card `Rendimentos da carteira` ([`src/web/features/wallet/wallet-yields-card.tsx`](../../src/web/features/wallet/wallet-yields-card.tsx)):**
   - Linhas 270–300: exibe `safeYields.projected.nextMonthCents` em **`Projeção mensal`** e `safeYields.projected.next12MonthsCents` em **`Projeção 12 meses`** diretamente do payload da API.
   - Linhas 123–182: unifica `realized.byAccount` e `projected.byAccount` em `unifiedRows`. Hoje, como `bills_pocket` vem em `projected.byAccount`, a linha exibe `Proj. +R$ X/mês · +R$ Y/12m · IR 22,5%` (linhas 319–332).
   - **Armadilhas de UI detectadas na inspeção quando `bills_pocket` sair de `projected.byAccount`:**
     1. *Badge `% CDI`:* nas linhas 143 e 156, `row.cdiPercentBps` só é preenchido a partir de `projected.byAccount`. Se `bills_pocket` vier apenas em `realized.byAccount`, perderia o badge `% CDI` caso o componente não leia `activeAccount?.cdiPercentBps ?? null`.
     2. *Subtítulo fallback incorreto:* nas linhas 333–343, quando `hasProjection` é `false` e a conta está ativa, o código cai no fallback literal **`'Sem % CDI configurado'`** — o que seria falso e confuso para uma `bills_pocket` com `100% CDI` configurado.
2. **Card individual da `Caixinha de Contas` ([`src/web/features/wallet/wallet-page.tsx`](../../src/web/features/wallet/wallet-page.tsx), linhas 627–650):**
   - Exibe hoje uma grade 2 colunas com `Rendimento acumulado` (linhas 629–638) e **`Projeção líquida (12m)`** (`billsPocket.cdiProjection.projected12MonthsYieldCents`, linhas 639–648).
   - Se a projeção de 12 meses da `bills_pocket` for excluída do card `Rendimentos da carteira`, manter `Projeção líquida (12m)` no card individual criaria dissonância visual direta na mesma tela `/carteira`.

---

## 3. Especificações Normativas a Atualizar ANTES do Código (`GOV-SCM-001` Nível 2)

Por alterar regra de negócio (`BR-009`, `BR-013`), requisitos (`REQ-006`, `REQ-007`, `REQ-015`), contrato (`CTR-001`) e tela (`UX-002`), os trechos exatos abaixo devem ser atualizados e validados antes de qualquer edição em `src/**`:

1. **[`PRD-002` — `docs/product/02-domain-and-business-rules.md`](../product/02-domain-and-business-rules.md):**
   - **`BR-009` (linha 145):** atualizar *Projeção de rendimento líquido* para restringir projeções CDI exclusivamente às caixinhas de acumulação/reserva (**`goal_pocket`** e **`emergency_reserve`** ativas com `% CDI` configurado e saldo `> 0`), explicitando que **`bills_pocket` não entra em projeções de rendimento** por possuir saldo volátil de curto prazo (mantendo `% CDI` opcional informativo e lançamento manual `kind = 'yield'`).
   - **`BR-013` (linha 172):** atualizar *Projeção Líquida Consolidada da Carteira (Mensal e 12 meses)* removendo `bills_pocket` da lista de papéis elegíveis (restringindo a `goal_pocket` e `emergency_reserve` ativos com `% CDI` configurado e saldo `> 0`), preservando `bills_pocket` normalmente em *Rendimentos Realizados da Carteira* (linha 171).
2. **[`PRD-003` — `docs/product/03-functional-requirements.md`](../product/03-functional-requirements.md):**
   - **`REQ-006` (Critério de Aceitação 5, linha 98):** remover a exigência de exibir projeção líquida em `bills_pocket` (evitando contradição normativa com `BR-009`), mantendo que `bills_pocket` aceita `% do CDI` opcional (`null` por padrão, configurável `>= 0` e limpável), exibe badge de `% CDI` quando configurado e não expõe campos de meta nem projeção de rendimento.
   - **`REQ-007` (Critério de Aceitação 4, linha 108):** reforçar que `goal_pocket` e `emergency_reserve` alimentam tanto o realizado quanto as projeções líquidas consolidadas de `REQ-015`.
   - **`REQ-015` (linhas 178–179 e Critérios de Aceitação 3–4, linhas 183–184):** remover `bills_pocket` da projeção líquida individual (linha 178) e consolidada (linha 179), explicitando no Critério 4 que `bills_pocket` entra exclusivamente no histórico realizado (`kind = 'yield'`) e **nunca** compõe a projeção consolidada da carteira.
3. **[`CTR-001` — `docs/architecture/03-contracts-and-interfaces.md`](../architecture/03-contracts-and-interfaces.md):**
   - **Seção 2.3 (linhas 91–92, `GET /api/v1/wallet?evolutionMonths=6|12`):** explicitar que `accounts[].cdiProjection` é calculado exclusivamente para `goal_pocket` e `emergency_reserve` com `% CDI` configurado (`null` para `operational` e `bills_pocket`), e que `yields.projected` (`nextMonthCents`, `next12MonthsCents`, `eligibleAccountsCount`, `eligibleBalanceCents`, `byAccount`) agrega exclusivamente `goal_pocket` e `emergency_reserve` ativas com `% CDI` configurado e saldo `> 0`, enquanto `yields.realized` continua incluindo `bills_pocket` (e arquivadas com rendimento no período).
4. **[`UX-002` — `docs/design/03-screens-and-interaction-specs.md`](../design/03-screens-and-interaction-specs.md):**
   - **`UX-SCR-003` (linhas 66–67, card `Rendimentos da carteira`):** explicitar que as projeções (`Projeção mensal` e `Projeção 12 meses`) consideram apenas `goal_pocket` e `emergency_reserve`; na lista unificada, quando `bills_pocket` aparecer por ter rendimento realizado no período/ano, exibe nome normalizado (`Caixinha de Contas` ou nome customizado), badge `% CDI` (quando configurado), valor realizado à direita e subtítulo neutro **`Saldo volátil · sem projeção`** (ou `Ano: +R$ X · Saldo volátil` na aba `Mês` quando realizado no mês for `0` e no ano `> 0`), permanecendo clicável para abrir ações da caixinha.
   - **`UX-SCR-003` (linha 71, card `Caixinha de Contas`):** atualizar a linha compacta de métricas para exibir apenas **`Rendimento acumulado`** (quando `> 0`), sem `Projeção líquida (12m)`, preservando badge `% CDI` (quando configurado) e todas as ações (`Lançar rendimento`, `Sacar / Transferir`, `Depositar`, `Gerenciar`).

**Especificações auditadas sem necessidade de alteração:** `DS-001`, `DS-002`, `UX-001`, `DB-001` e `ARC-001` (nenhuma migração SQL, nenhum token/componente novo e nenhuma rota nova).

---

## 4. Análise de Coerência: Projeção Mensal vs. Projeção 12 Meses (Decisão Humana)

| Critério | **Opção A (Recomendada):** Excluir `bills_pocket` de **ambas** as projeções (mensal e 12m) e do card individual | **Opção B:** Excluir `bills_pocket` apenas da **Projeção 12 meses**, mantendo-a na **Projeção mensal** |
| :--- | :--- | :--- |
| **Coerência matemática no card** | **Total:** `Projeção 12 meses` corresponde exatamente à capitalização anual das mesmas caixinhas exibidas em `Projeção mensal`. | **Quebrada:** no mesmo card, `Projeção mensal` e `Projeção 12 meses` somariam universos diferentes de caixinhas (parecendo bug de cálculo). |
| **Realismo financeiro** | **Alto:** o saldo de `bills_pocket` é sacado ao longo do próprio mês para pagar contas/faturas; projetar até mesmo 1 mês inteiro sobre o saldo de hoje infla o número. | **Baixo:** se o usuário reservar R\$ 6.000 hoje para pagar faturas em 5 dias, a `Projeção mensal` ainda projetaria 30 dias de rendimento sobre os R\$ 6.000. |
| **Simplicidade de contrato (`CTR-001`)** | **Máxima:** 1 único predicado de elegibilidade (`goal_pocket \| emergency_reserve`); `eligibleAccountsCount`, `eligibleBalanceCents` e `projected.byAccount` têm significado único e sem ambiguidade. | **Complexa:** `eligibleAccountsCount` e `eligibleBalanceCents` ficariam ambíguos (1m vs. 12m) e `projected.byAccount` exigiria exceção `projected12MonthsYieldCents: 0` apenas para `bills_pocket`. |
| **Paridade na tela `/carteira`** | **Total:** nem `Rendimentos da carteira` nem o card individual da `bills_pocket` exibem projeção; na lista de rendimentos realizados, a linha da `bills_pocket` comunica claramente **`Saldo volátil · sem projeção`**. | **Parcial:** exige explicar por que a `bills_pocket` projeta 1 mês mas não 12 meses. |

- **Decisão humana aprovada (2026-12-30):** **Opção A aprovada** — excluir `bills_pocket` de ambas as projeções da carteira (`nextMonthCents` e `next12MonthsCents`), retornar `cdiProjection: null` para `bills_pocket`, exibir subtítulo neutro **`Saldo volátil · sem projeção`** na linha da `bills_pocket` no card `Rendimentos da carteira` (quando houver rendimento realizado) e manter apenas `Rendimento acumulado` (sem `Projeção líquida (12m)`) no card individual da `bills_pocket`.

---

## 5. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 2** (alteração de regra de projeção e contrato em `PRD-002`, `PRD-003`, `CTR-001` e `UX-002`, sem alteração de schema SQL ou arquitetura).
- **Papéis da Onda 3 envolvidos:** `AGT-BE-001` (domínio + serviço `wallet` + testes unitários/integração), `AGT-FE-001` (`WalletYieldsCard` + `WalletPage` + testes de componente) e `AGT-QA-001` (E2E Playwright `390×844` e `1920×1080` + `axe-core` + 4 portões do CI). **`AGT-UI-001` não é necessário.**
- **Riscos de regressão e testes existentes a atualizar:**
  1. **`CR-010` (`bills_pocket` com `% CDI` opcional e 3 destinos de rendimento):** risco de quebrar configuração de `% CDI` ou `POST /api/v1/accounts/:id/yield` se `isYieldSupportedRole` for alterado indevidamente → mitigar mantendo `isYieldSupportedRole` intacto e criando o novo predicado `isYieldProjectionEligibleRole`. Atualizar apenas a asserção de `cdiProjection` em [`tests/integration/cr010-bills-pocket-yield-and-destination.test.ts`](../../tests/integration/cr010-bills-pocket-yield-and-destination.test.ts) (linhas 125–127) e [`tests/components/features/bills-pocket-yield.test.tsx`](../../tests/components/features/bills-pocket-yield.test.tsx) (linha 358).
  2. **Testes do `CR-016` que hoje afirmam inclusão de `bills_pocket` na projeção:** atualizar [`tests/unit/domain/cdi.test.ts`](../../tests/unit/domain/cdi.test.ts), [`tests/integration/cr016-wallet-yield-overview.test.ts`](../../tests/integration/cr016-wallet-yield-overview.test.ts), [`tests/components/features/wallet-page.test.tsx`](../../tests/components/features/wallet-page.test.tsx) e [`tests/e2e/cr016-wallet-yield-overview-and-projections.spec.ts`](../../tests/e2e/cr016-wallet-yield-overview-and-projections.spec.ts) para validar explicitamente a **exclusão** da `bills_pocket` das projeções e sua **preservação** no realizado.
  3. **Estado vazio de `WalletYieldsCard`:** caso o usuário tenha apenas `bills_pocket` com `% CDI` e **nenhum** rendimento realizado no ano (nem `goal_pocket`/`emergency_reserve`), `isCompletelyEmpty` será `true` e o estado vazio continuará acionável (`firstYieldEligiblePocket` abre ações da `bills_pocket` para lançar rendimento).

---

## 6. Proposta de Solução (Opção A Recomendada)

1. **Domínio ([`src/domain/ledger.ts`](../../src/domain/ledger.ts) e [`src/domain/cdi.ts`](../../src/domain/cdi.ts)):**
   - Adicionar `export function isYieldProjectionEligibleRole(role: AccountRole): boolean` em `src/domain/ledger.ts` retornando `role === 'goal_pocket' || role === 'emergency_reserve'` (mantendo `isYieldSupportedRole` inalterada).
   - Em `buildWalletYieldOverview` (`src/domain/cdi.ts`, linha 286), substituir `!isYieldSupportedRole(account.accountRole)` por `!isYieldProjectionEligibleRole(account.accountRole)`.
2. **Backend ([`src/server/modules/wallet/service.ts`](../../src/server/modules/wallet/service.ts)):**
   - Em `buildSingleAccountSummary` (linha 314), substituir `isYieldSupportedRole(row.role)` por `isYieldProjectionEligibleRole(row.role)` no cálculo de `cdiProjection` (retornando `null` para `bills_pocket`, independentemente de `cdiPercentBps`).
   - Manter `realizedYieldRows` (linhas 591–613), `createAccount` (linhas 756–760), `updateAccount` (linha 857) e `recordAccountYield` (linha 1197) inalterados.
3. **Frontend ([`src/web/features/wallet/wallet-yields-card.tsx`](../../src/web/features/wallet/wallet-yields-card.tsx) e [`src/web/features/wallet/wallet-page.tsx`](../../src/web/features/wallet/wallet-page.tsx)):**
   - Em `WalletYieldsCard`:
     - Ao montar `unifiedRows` a partir de `realized.byAccount`, preencher `cdiPercentBps: activeAccount?.cdiPercentBps ?? null` para preservar o badge `% CDI` na linha da `bills_pocket` ativa quando configurado;
     - Na renderização de `metadata` (linhas 319–343), quando `!hasProjection && !row.isArchived && row.accountRole === 'bills_pocket'`:
       - Se `period === 'month' && row.realizedPeriodCents === 0 && row.realizedYearCents > 0`: exibir `Ano: +R$ X · Saldo volátil`;
       - Caso contrário: exibir **`Saldo volátil · sem projeção`**.
   - Em `WalletPage` (linhas 627–650):
     - No card individual da `Caixinha de Contas` (`bills_pocket`), exibir apenas o bloco `Rendimento acumulado` quando `billsPocket.totalYieldCents > 0`, removendo o bloco `Projeção líquida (12m)`.

---

## 7. Critérios Objetivos de Aceitação

- [x] **Specs normativas atualizadas antes do código:** `PRD-002` (`BR-009`, `BR-013`), `PRD-003` (`REQ-006`, `REQ-007`, `REQ-015`), `CTR-001` (Seção 2.3) e `UX-002` (`UX-SCR-003`) atualizadas e validadas com `python3 scripts/validate-docs.py --strict-approved` + revisão `doc-guardian`.
- [x] **Exclusão de `bills_pocket` das projeções no domínio e na API:** com uma `bills_pocket` ativa possuindo saldo alto e `100% CDI` configurado, `GET /api/v1/wallet` retorna `account.cdiProjection === null` para a `bills_pocket` e **não** inclui a `bills_pocket` em `yields.projected.nextMonthCents`, `yields.projected.next12MonthsCents`, `yields.projected.eligibleAccountsCount`, `yields.projected.eligibleBalanceCents` nem `yields.projected.byAccount`.
- [x] **Preservação integral do realizado e do fluxo `CR-010`:** lançamentos `kind = 'yield'` na `bills_pocket` continuam compondo exatamente `yields.realized.monthCents`, `yields.realized.yearCents`, `yields.realized.byAccount` e `account.totalYieldCents`; `% CDI` opcional e `POST /api/v1/accounts/:id/yield` com os 3 destinos (`keep_in_pocket`, `transfer`, `apply_reservation`) seguem funcionando sem regressão.
- [x] **UX/UI coerente em `/carteira` (`390×844` e `1920×1080`):**
  - No card `Rendimentos da carteira`, a linha da `bills_pocket` (quando houver rendimento realizado) exibe nome normalizado (`Caixinha de Contas` ou nome customizado), badge `% CDI` (se configurado), valor realizado à direita (`whitespace-nowrap`, `DS-TOK-006`) e subtítulo neutro **`Saldo volátil · sem projeção`** (ou `Ano: +R$ X · Saldo volátil` na aba `Mês` quando realizado no mês for `0` e no ano `> 0`), clicável para abrir ações da conta;
  - No card individual da `Caixinha de Contas`, `Projeção líquida (12m)` não é exibida, mantendo `Rendimento acumulado` quando `> 0`.
- [x] **Cobertura de testes de regressão:**
  - Unitário (`tests/unit/domain/ledger.test.ts` e `tests/unit/domain/cdi.test.ts`) garantindo que `bills_pocket` entra no realizado e nunca infla projeções mensal/12m;
  - Integração Postgres (`tests/integration/cr016-wallet-yield-overview.test.ts` e `tests/integration/cr010-bills-pocket-yield-and-destination.test.ts`);
  - Componente (`tests/components/features/wallet-page.test.tsx` e `tests/components/features/bills-pocket-yield.test.tsx`);
  - E2E Playwright (`tests/e2e/cr016-wallet-yield-overview-and-projections.spec.ts` em `390×844` e `1920×1080`) com `axe-core` WCAG 2.1 AA sem violações.
- [x] **4 portões do CI (`GOV-CI-001`) verdes** (`typecheck/lint`, `unit/component`, `integration Postgres`, `build + E2E + axe-core`).

---

## 8. Verificação e Fechamento

- **Data de fechamento:** `2026-12-30`
- **Branch:** `feat/cr-019-exclude-bills-pocket-from-yield-projections`
- **Parecer `AGT-GOV-001` (`doc-guardian`):** **Aprovado** (`python3 scripts/validate-docs.py --strict-approved` verde + grafo de impacto verificado para `PRD-002`, `PRD-003`, `CTR-001` e `UX-002`, sem contradições semânticas).
- **Parecer `AGT-QA-001` (Auditoria Independente):** **Aprovado** (0 defeitos funcionais, contábeis, visuais ou WCAG 2.1 AA em `390×844` e `1920×1080`).
- **Commits da entrega:**
  1. `1f1b2b8` — `docs(cr-019): atualizar especificações normativas para excluir bills_pocket das projeções de rendimento` (`PRD-002`, `PRD-003`, `CTR-001`, `UX-002` + `CR-019`)
  2. `38df9ca` — `feat(wallet): exclui bills_pocket das projeções de rendimento CDI no domínio e API (CR-019)` (`AGT-BE-001`)
  3. `f23d286` — `feat(carteira): atualizar UI da Caixinha de Contas sem projeções de rendimento (CR-019)` (`AGT-FE-001`)
  4. `2e190d5` — `test(e2e): atualizar testes de Carteira e Rendimentos para exclusão de bills_pocket das projeções (CR-019)` (`AGT-QA-001`)
- **Evidências dos 4 portões do CI (`GOV-CI-001`):**
  - **Documentação (`GOV-001`):** `python3 scripts/validate-docs.py --strict-approved` → **PASS** (29 documentos canônicos e 64 arquivos Markdown)
  - **Portão 1 (Estático):** `npm run typecheck && npm run lint` → **PASS** (0 erros TS/ESLint)
  - **Portão 2 (Unit & Component):** `npm run test:unit` (19 arquivos / 96 testes) e `npm run test:components` (25 arquivos / 149 testes, com `axe-core`) → **PASS**
  - **Portão 3 (Integração Postgres 16):** `npm run test:integration` (14 arquivos / 62 testes em `postgres:16-alpine`) → **PASS**
  - **Portão 4 (Build + E2E + axe-core):** `npm run build && npm run test:e2e` (`iphone-390` + `desktop-1920`) → **PASS** (177 passed, 1 skipped mobile-only, 0 failed, 0 violações WCAG 2.1 AA)
