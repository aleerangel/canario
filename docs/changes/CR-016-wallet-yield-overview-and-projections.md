---
doc_id: CR-016
title: Visão consolidada de Rendimentos da Carteira (realizado mês/ano e projeções líquidas)
status: verified
normative: false
owner_scope: change-management
change_level: 2
depends_on:
  - GOV-006
  - PRD-002
  - PRD-003
  - UX-001
  - UX-002
  - DS-001
  - DS-002
  - CTR-001
last_updated: 2026-12-29
---

# Solicitação de Mudança `CR-016` — Visão consolidada de Rendimentos da Carteira (realizado mês/ano e projeções líquidas)

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** Domínio (`src/domain/cdi.ts`, `src/domain/contracts/wallet.ts`), API somente-leitura (`GET /api/v1/wallet`) e UI Mobile iOS PWA (`390×844`) / Desktop (`1920×1080`) na rota `/carteira` (`src/web/features/wallet/wallet-page.tsx`).
- **Sintoma observado (lacuna funcional atual):**
  1. Hoje a tela `/carteira` exibe apenas indicadores isolados por card de caixinha — **`Rendimento acumulado`** (soma histórica total de todos os tempos, sem filtro temporal) e **`Projeção líquida (12m)`** — dispersos entre o card da `Caixinha de Contas` (`bills_pocket`) e a lista de `Reserva & Metas` (`emergency_reserve` e `goal_pocket`).
  2. O usuário **não consegue enxergar de forma consolidada**:
     - Quanto a carteira **realmente rendeu no mês corrente** nem **no ano corrente** (com decomposição por caixinha a partir dos lançamentos `kind = 'yield'`);
     - Quanto a carteira **está projetada para render líquida no próximo mês** e **em 12 meses** somando todas as caixinhas ativas com `% CDI` configurado (`goal_pocket`, `emergency_reserve` e `bills_pocket` com CDI), usando a taxa CDI vigente cacheada e a alíquota de IR regressivo individual de cada caixinha (`BR-009`).
  3. Embora o backend já calcule `projectedNextMonthYieldCents` por caixinha em `calculateCdiProjection`, esse valor **nunca é exibido na UI** nem somado no nível da carteira.
- **Comportamento esperado (`Nível 2` — Evolução `1.1+`):**
  1. Oferecer em `/carteira` uma visão consolidada de **Rendimentos da Carteira** com:
     - **Rendimento realizado** da carteira no **mês corrente** e no **ano corrente** (`America/Sao_Paulo`), com alternância clara (`Mês | Ano`) e decomposição por caixinha a partir dos lançamentos `kind = 'yield'` (`status = 'paid'`);
     - **Projeções de rendimento líquido** consolidadas da carteira (**mensal** e **12 meses**) e decompostas por caixinha ativa elegível (`goal_pocket`, `emergency_reserve` e `bills_pocket` com `% CDI` configurado), combinando saldo atual + `% CDI` da caixinha + taxa CDI vigente cacheada + regra de IR regressivo de `BR-009`.

---

## 2. Diagnóstico Atual Comprovado no Código e nas Especificações

### 2.1 Domínio (`src/domain/**`)
1. **[`src/domain/cdi.ts`](../../src/domain/cdi.ts) (linhas 16–113):**
   - `getRegressiveIrRateBps(daysRemaining)` (linhas 16–30) já implementa integralmente a tabela regressiva de `BR-009`: `null` ou `≤ 180` dias → `2250` (`22,5%`), `≤ 360` → `2000` (`20,0%`), `≤ 720` → `1750` (`17,5%`), `> 720` → `1500` (`15,0%`).
   - `calculateCdiProjection` (linhas 52–113) já calcula por caixinha: `annualCdiBps`, `cdiPercentBps`, `irRateBps`, `netAnnualRateBps`, `projectedNextMonthYieldCents` (`Math.round(positiveBalance * netMonthlyRate)`) e `projected12MonthsYieldCents` (`Math.round(positiveBalance * netAnnualRate)`), zerando projeções quando `currentBalanceCents <= 0` (linhas 68–72).
   - **Lacuna:** não existe função pura de domínio para consolidar rendimentos realizados (mês/ano) e projeções líquidas agregadas (próximo mês e 12 meses) da carteira.
2. **[`src/domain/ledger.ts`](../../src/domain/ledger.ts) (linhas 42–44):**
   - `isYieldSupportedRole(role)` já retorna `true` para `bills_pocket`, `goal_pocket` e `emergency_reserve` (após `CR-010`).
3. **[`src/domain/date.ts`](../../src/domain/date.ts) (linhas 4, 78–115):**
   - `CANONICAL_TIMEZONE = 'America/Sao_Paulo'`, `getTodayInSaoPaulo`, `getYearMonthFromIsoDate` e `getMonthBounds` já existem e padronizam limites de mês calendário sem dependência de fuso UTC do servidor.
4. **[`src/domain/contracts/wallet.ts`](../../src/domain/contracts/wallet.ts) (linhas 25–59 e 279–305):**
   - `accountSummarySchema` (linhas 38–57) expõe apenas `totalYieldCents` (acumulado de todos os tempos) e `cdiProjection` (que já inclui `projectedNextMonthYieldCents` e `projected12MonthsYieldCents`).
   - `walletOverviewResponseSchema` (linhas 279–303) expõe `patrimony`, `cdi`, `emergencyReserve`, `accounts` e `reservations`, **sem bloco consolidado de `yields`**.

### 2.2 Banco de Dados e Índices (`src/server/db/schema/**`)
1. **[`src/server/db/schema/transactions.ts`](../../src/server/db/schema/transactions.ts) (linhas 36, 39–40, 46–47, 87–89):**
   - Lançamentos de rendimento são persistidos com `kind = 'yield'`, `direction = 'in'`, `status = 'paid'`, `accountId` preenchido e `paidDate` (`DATE`) preenchido (`resolvePaidTimestamp` em `recordAccountYield`, [`src/server/modules/wallet/service.ts`](../../src/server/modules/wallet/service.ts) linhas 1309–1315).
   - O índice parcial **`idx_tx_paid_month`** em `(user_id, paid_date DESC, scope, kind) WHERE status = 'paid'` (linhas 87–89, documentado em `DB-IDX-001`) já acelera consultas SARGable por intervalo de `paid_date` e `kind = 'yield'`.
2. **[`src/server/db/schema/accounts.ts`](../../src/server/db/schema/accounts.ts) (linhas 25, 29, 31, 33) e [`src/server/db/schema/indicators.ts`](../../src/server/db/schema/indicators.ts) (linhas 4–13):**
   - Todas as colunas necessárias (`accounts.role`, `accounts.cdi_percent_bps`, `accounts.target_date`, `accounts.archived_at`, `economic_indicators.rate_bps`, `reference_date`) já existem.
3. **Conclusão de schema:** **Nenhuma migração Drizzle (`drizzle/*.sql`) é necessária.**

### 2.3 Backend / API (`src/server/modules/wallet/service.ts` e `src/server/app.ts`)
1. **[`src/server/app.ts`](../../src/server/app.ts) (linhas 543–548):**
   - `GET /api/v1/wallet?evolutionMonths=6|12` delega diretamente para `getWalletOverview(db, user.id, query)`.
2. **[`src/server/modules/wallet/service.ts`](../../src/server/modules/wallet/service.ts):**
   - `buildAccountSummaries` (linhas 178–282): agrega `totalYieldCents` histórico por conta na query `paidAggRows` (linhas 202–216) somente para contas ativas (`includeArchived: false`, linha 522), sem segmentação por mês ou ano corrente.
   - `buildSingleAccountSummary` (linhas 310–320): já calcula `cdiProjection` para toda conta ativa com `isYieldSupportedRole(row.role) && row.cdiPercentBps !== null` — incluindo `bills_pocket`, `goal_pocket` e `emergency_reserve`.
   - `getWalletOverview` (linhas 494–659): executa 1 leitura de `economic_indicators` (`resolveCurrentCdiIndicator`) + 6 consultas somente-leitura em paralelo via `Promise.all` (zero escritas em `GET`), retornando `{ patrimony, cdi, emergencyReserve, accounts, reservations }` — **sem agregação de rendimentos realizados (mês/ano) nem projeções consolidadas da carteira**.

### 2.4 Frontend (`src/web/features/wallet/**`)
1. **[`src/web/features/wallet/use-wallet.ts`](../../src/web/features/wallet/use-wallet.ts) (linhas 37–42 e 60–67):**
   - `useWalletOverviewQuery` consome `GET /api/v1/wallet` e `invalidateFinancialQueries` já invalida `WALLET_QUERY_KEYS.all` após qualquer mutação de conta, transferência ou `recordAccountYield` (linhas 135–149).
2. **[`src/web/features/wallet/wallet-page.tsx`](../../src/web/features/wallet/wallet-page.tsx):**
   - Layout em grade 2 colunas no Desktop (`lg:grid-cols-[1.15fr_1fr]`, linha 436) e coluna única empilhada no Mobile `390px`:
     - Coluna esquerda: `Patrimônio total` (linhas 440–521), `Contas operacionais` (linhas 524–563), `Caixinha de Contas` (linhas 566–746);
     - Coluna direita: `Reserva & Metas` (linhas 751–909).
   - No card `Caixinha de Contas` (linhas 609–632) e nos itens de `Reserva & Metas` (linhas 858–878), exibe apenas `Rendimento acumulado` (all-time) e `Projeção líquida (12m)`. **Não existe** card consolidado de rendimentos da carteira, nem alternância `Mês | Ano`, nem exibição de `projectedNextMonthYieldCents`.

---

## 3. Especificações Normativas a Atualizar ANTES do Código (`GOV-SCM-001` Nível 2)

Por se tratar de uma **evolução funcional e de contrato (`change_level: 2`)**, os documentos normativos abaixo devem ser atualizados e validados antes de qualquer alteração em `src/**`:

1. **[`PRD-002` — `docs/product/02-domain-and-business-rules.md`](../product/02-domain-and-business-rules.md):**
   - **`BR-003` (linha 91):** explicitar que lançamentos `kind = 'yield'` (`status = 'paid'`) alimentam os agregados de **Rendimentos da Carteira** (mês e ano correntes e decomposição por caixinha) mantendo neutralidade contábil nas receitas operacionais e no *Livre para Gastar*.
   - **`BR-009` (linhas 142–150):** explicitar que a projeção de rendimento líquido da carteira (próximo mês e 12 meses) é a soma das projeções líquidas individuais das caixinhas **ativas** com `% CDI` configurado (`goal_pocket`, `emergency_reserve` e `bills_pocket` com CDI), preservando individualmente a alíquota regressiva de IR de cada caixinha conforme seu `target_date` (fallback `22,5%` sem prazo).
   - **`BR-013` (linhas 165–170):** adicionar as fórmulas canônicas de **Rendimentos Realizados da Carteira (Mês e Ano em `America/Sao_Paulo`)** e **Projeção Líquida Consolidada da Carteira (Mensal e 12 meses)**.
2. **[`PRD-003` — `docs/product/03-functional-requirements.md`](../product/03-functional-requirements.md):**
   - **`REQ-007` (linhas 101–107):** referenciar que rendimentos realizados e projeções líquidas por caixinha alimentam a visão consolidada de rendimentos da carteira em `REQ-015`.
   - **`REQ-015` (linhas 172–180):** incluir em *Entradas/Saídas* e *Critérios de Aceitação* o bloco **Rendimentos da Carteira** (realizado no mês e no ano com alternância e decomposição por caixinha a partir de `kind = 'yield'`; projeção líquida mensal e em 12 meses agregada e por caixinha ativa com `% CDI`; paridade exata entre total consolidado e soma das caixinhas).
3. **[`UX-002` — `docs/design/03-screens-and-interaction-specs.md`](../design/03-screens-and-interaction-specs.md):**
   - **`UX-SCR-003` (linhas 60–68):** especificar a anatomia, interações e estados (com dados, sem rendimentos realizados, sem caixinhas CDI, mobile `390px` e desktop) do card **Rendimentos da carteira** em `/carteira`, incluindo alternância `Mês | Ano`, projeções líquidas mensal e 12m, decomposição *hairline* por caixinha clicável (para abrir ações/lançar rendimento), padronização do rótulo **`Caixinha de Contas`** na decomposição patrimonial e na exibição da `bills_pocket` (em vez de `"Contas"` / `"Caixinha Contas"`) e garantia `DS-TOK-006` (zero truncamento de valores monetários).
4. **[`CTR-001` — `docs/architecture/03-contracts-and-interfaces.md`](../architecture/03-contracts-and-interfaces.md):**
   - **Seção 2.3 (linha 91, `GET /api/v1/wallet?evolutionMonths=6|12`):** documentar o campo aditivo retrocompatível `yields` na resposta `200` com subcampos `referenceMonth`, `referenceYear`, `realized` (`monthCents`, `yearCents`, `byAccount[]`) e `projected` (`nextMonthCents`, `next12MonthsCents`, `eligibleAccountsCount`, `eligibleBalanceCents`, `byAccount[]`).

**Especificações auditadas sem necessidade de alteração:**
- **`UX-001` (`UX-IA-001`, `UX-FLOW-004`):** mantém a rota canônica `/carteira` e o fluxo existente de caixinhas/CDI sem adicionar abas ou rotas novas.
- **`DS-001` & `DS-002`:** 100% dos tokens (`DS-TOK-004`, `DS-TOK-006`) e componentes base (`Card`, `CardDivider`, `SegmentedControl`, `Badge`, `ListRow`, `Button`) já existem; nenhum novo token ou componente base em `src/web/components/ui/**` é necessário.
- **`DB-001`:** nenhuma tabela, coluna ou índice novo é necessário (`idx_tx_paid_month` já cobre a consulta).

---

## 4. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 2** (evolução funcional `1.1+` com ampliação aditiva de `PRD-002`, `PRD-003`, `UX-002` e `CTR-001`, sem alterar stack, schema SQL ou fronteiras arquiteturais).
- **Papéis da Onda 3 envolvidos:** `AGT-BE-001` (domínio + contrato + serviço `GET /api/v1/wallet` + testes unitários/integração), `AGT-FE-001` (card de Rendimentos em `/carteira` + testes de componente) e `AGT-QA-001` (E2E `390×844` e `1920×1080`, `axe-core` WCAG 2.1 AA, auditoria visual e 4 portões do CI). **`AGT-UI-001` não é necessário.**
- **Fórmulas canônicas e regras de contorno:**
  1. **Rendimento Realizado (`America/Sao_Paulo`):**
     - `todayIsoDate = getTodayInSaoPaulo(now)`; `referenceMonth = YYYY-MM` (`monthStart = YYYY-MM-01`, `monthEnd = último dia do mês via getMonthBounds`); `referenceYear = YYYY` (`yearStart = YYYY-01-01`, `yearEnd = YYYY-12-31`).
     - Filtra exclusivamente `transactions` com `user_id = userId`, `status = 'paid'`, `kind = 'yield'`, `account_id IS NOT NULL` e `paid_date BETWEEN yearStart AND yearEnd`.
     - **Mês corrente:** $\sum \text{amount\_cents}$ onde `paid_date BETWEEN monthStart AND monthEnd`.
     - **Ano corrente:** $\sum \text{amount\_cents}$ onde `paid_date BETWEEN yearStart AND yearEnd`.
     - **Contas arquivadas no histórico realizado:** caixinhas que receberam rendimento no mês/ano corrente e foram arquivadas posteriormente **permanecem contabilizadas no rendimento realizado** (com `isArchived: true` para exibição discreta e sem ação de clique), evitando que o rendimento anual/mensal realizado da carteira "encolha" retroativamente ao concluir e arquivar uma meta.
  2. **Projeção Líquida Consolidada e por Caixinha (`BR-009`):**
     - Considera exclusivamente contas **ativas** (`archived_at IS NULL`) com papel elegível (`isYieldSupportedRole(role)` → `goal_pocket`, `emergency_reserve`, `bills_pocket`) e `cdi_percent_bps IS NOT NULL`.
     - Reaproveita exatamente o `cdiProjection` já calculado por `calculateCdiProjection` para cada caixinha (saldo positivo `Math.max(0, currentBalanceCents)`, taxa CDI vigente cacheada `cdi.annualRateBps` com fallback conservador se necessário, `% CDI` da caixinha e alíquota de IR regressivo por `targetDate` ou `22,5%` sem prazo).
     - **Agregação exata em centavos (sem erro de arredondamento):**
       - `projected.nextMonthCents = Σ(acc.cdiProjection.projectedNextMonthYieldCents)`
       - `projected.next12MonthsCents = Σ(acc.cdiProjection.projected12MonthsYieldCents)`
       - Garante paridade exata de centavos entre o card consolidado e os cards individuais em `/carteira` (nunca média ponderada aproximada).
     - Contas operacionais (`operational`) e caixinhas sem `% CDI` (`cdiPercentBps === null`) entram com projeção ausente (`não elegíveis`), sem distorcer a soma.
- **Desempenho (`NFR-PERF-001`, `p95 ≤ 500 ms` e orçamento `10 ms` CPU no Cloudflare Workers):**
  - Apenas **1 consulta SQL adicional somente-leitura**, executada em paralelo dentro do `Promise.all` já existente em `getWalletOverview` (zero escritas em `GET`, zero chamadas HTTP extras do cliente).
  - A consulta utiliza `paid_date >= yearStart AND paid_date <= yearEnd` + `status = 'paid'` + `kind = 'yield'`, aproveitando `idx_tx_paid_month` (SARGable, `< 5 ms` típico no Neon Postgres) e retornando no máximo 1 linha por caixinha com rendimento no ano.
  - A consolidação das projeções ocorre 100% em memória sobre `accountSummaries` (`O(N)` com dezenas de contas, `< 0,1 ms` CPU).
- **Layout Mobile (`390×844`), Desktop (`1920×1080`), Zero Truncamento (`DS-TOK-006`) e Estados Vazios:**
  - **Zero truncamento monetário:** todos os valores usam `money-value whitespace-nowrap` (`tabular-nums lining-nums`), nunca `truncate`/`text-ellipsis`. Em `390px`, o bloco de KPIs usa destaque principal para o realizado do período + grade 2 colunas limpa (`Projeção mês` e `Projeção 12m`) com fonte `text-sm` (`14px`) e `min-w-0` seguro para valores na casa de milhões (`+R$ 123.456,78`).
  - **Decomposição por caixinha sem overflow:** cada linha mostra nome + badge `% CDI` (ou `Arquivada`) à esquerda, valor principal realizado (ou projeção mensal quando sem realizado) à direita sem quebra, e metadados compactos na linha inferior (`Proj. +R$ X/mês · +R$ Y/12m · IR 22,5%`).
  - **Estados vazios tratados explicitamente:**
    1. *Com projeção CDI, mas sem rendimento realizado no mês (ou no ano):* exibe `R$ 0,00` no realizado, mantém as projeções líquidas mensal e 12m visíveis, e mostra a decomposição das caixinhas CDI com sua projeção e indicação discreta de ausência de rendimento lançado no período;
    2. *Sem rendimentos realizados no ano e sem nenhuma caixinha com `% CDI` configurado:* exibe estado vazio compacto e acionável (sem prosa didática, `DS-PRIN-001`) com atalho direto para criar caixinha (se não houver caixinhas) ou configurar/lançar rendimento.
- **Riscos de regressão:**
  1. Quebra de testes existentes de componente que mockam `WalletOverviewResponse` sem o novo campo `yields` → mitigar atualizando os mocks dos testes e mantendo fallback defensivo seguro na leitura de `data?.yields` na UI.
  2. Divergência de fuso horário na virada de mês/ano (ex.: `31/12 22:00 BRT` = `01/01 01:00 UTC`) → mitigar usando exclusivamente `getTodayInSaoPaulo(now)` e `getMonthBounds` com testes determinísticos injetando `now`.
  3. Quebra de `BR-003` (rendimentos vazando para receitas do Dashboard/Extrato) → nenhuma alteração em `dashboard`, `transactions` ou `liquidity`; manter cobertura de regressão.
  4. Poluição visual ou violação de `DS-COMP-004` (cards aninhados) em `/carteira` → usar um único `<Card>` com `<CardDivider />` e zero prosa explicativa.

---

## 5. Proposta de Solução

### 5.1 Domínio e Contrato de Dados (`src/domain/cdi.ts` e `src/domain/contracts/wallet.ts`)
1. **Função pura em [`src/domain/cdi.ts`](../../src/domain/cdi.ts):**
   - Criar `buildWalletYieldOverview(...)` para agregar de forma determinística:
     - `realized`: totais `monthCents` e `yearCents` + lista `byAccount` ordenada por maior rendimento no ano (desempate por `monthCents` desc e `accountName` asc);
     - `projected`: totais `nextMonthCents`, `next12MonthsCents`, `eligibleAccountsCount`, `eligibleBalanceCents` + lista `byAccount` (somente contas ativas com `cdiProjection !== null`, ordenada por maior `projected12MonthsYieldCents` desc e `accountName` asc).
2. **Extensão aditiva em [`src/domain/contracts/wallet.ts`](../../src/domain/contracts/wallet.ts) (`GET /api/v1/wallet`):**
   ```ts
   export const walletRealizedYieldAccountSchema = z.object({
     accountId: z.string().uuid(),
     accountName: z.string().min(1).max(80),
     accountRole: accountRoleSchema,
     isArchived: z.boolean(),
     monthCents: nonNegativeCentsSchema,
     yearCents: nonNegativeCentsSchema,
   });

   export const walletProjectedYieldAccountSchema = z.object({
     accountId: z.string().uuid(),
     accountName: z.string().min(1).max(80),
     accountRole: accountRoleSchema,
     currentBalanceCents: signedCentsSchema,
     cdiPercentBps: basisPointsSchema,
     irRateBps: basisPointsSchema,
     netAnnualRateBps: basisPointsSchema,
     projectedNextMonthYieldCents: nonNegativeCentsSchema,
     projected12MonthsYieldCents: nonNegativeCentsSchema,
   });

   export const walletYieldOverviewSchema = z.object({
     referenceMonth: yearMonthSchema, // YYYY-MM em America/Sao_Paulo
     referenceYear: z.number().int().min(2000).max(2100),
     realized: z.object({
       monthCents: nonNegativeCentsSchema,
       yearCents: nonNegativeCentsSchema,
       byAccount: z.array(walletRealizedYieldAccountSchema),
     }),
     projected: z.object({
       nextMonthCents: nonNegativeCentsSchema,
       next12MonthsCents: nonNegativeCentsSchema,
       eligibleAccountsCount: z.number().int().min(0),
       eligibleBalanceCents: nonNegativeCentsSchema,
       byAccount: z.array(walletProjectedYieldAccountSchema),
     }),
   });
   ```
   - Adicionar `yields: walletYieldOverviewSchema` em `walletOverviewResponseSchema` e em `WalletOverviewResponse` (`src/server/modules/wallet/service.ts`).

### 5.2 Backend (`src/server/modules/wallet/service.ts`)
- Dentro de `getWalletOverview(db, userId, query, now)`:
  - Derivar `monthBounds = getMonthBounds(currentMonth)`, `referenceYear = Number(todayIsoDate.slice(0, 4))`, `yearStart = "${referenceYear}-01-01"`, `yearEnd = "${referenceYear}-12-31"`.
  - Adicionar 1 consulta somente-leitura ao `Promise.all` existente, filtrando `transactions` (`userId`, `status = 'paid'`, `kind = 'yield'`, `accountId IS NOT NULL`, `paidDate >= yearStart`, `paidDate <= yearEnd`) com `INNER JOIN accounts` para obter `accountName`, `accountRole`, `isArchived`, `monthCents` (via `CASE WHEN paid_date >= monthStart AND paid_date <= monthEnd`) e `yearCents`.
  - Consolidar `yields` com `buildWalletYieldOverview` combinando as linhas realizadas + os `accountSummaries` ativos já carregados e devolver no payload de `GET /api/v1/wallet`.

### 5.3 Frontend (`src/web/features/wallet/wallet-page.tsx` + `src/web/features/wallet/wallet-yields-card.tsx`)
- Criar componente enxuto e focado `WalletYieldsCard` em `src/web/features/wallet/wallet-yields-card.tsx` (100% construído com os componentes oficiais de `@web/components/ui`: `Card`, `CardContent`, `CardDivider`, `SegmentedControl`, `Badge`, `ListRow`, `Button`), renderizado em `WalletPage` no topo da coluna direita (logo acima de `Reserva & Metas` no Desktop, equilibrando visualmente com `Patrimônio total`; no Mobile `390px`, aparece em fluxo linear após `Caixinha de Contas` e antes de `Reserva & Metas`, ou imediatamente após `Patrimônio total` se preferido — posicioná-lo no topo da coluna direita mantém a grade 2 colunas limpa sem criar novas colunas ou quebrar a hierarquia existente):
  - **Cabeçalho:** título **`Rendimentos da carteira`** + `SegmentedControl` **`Mês | Ano`** (`size="sm"`, `aria-label="Período de rendimentos realizados"`).
  - **Bloco de KPIs (dentro do mesmo `<Card>`, sem cards aninhados):**
    - Destaque do período selecionado: rótulo dinâmico (`Realizado em Dez/2026` ou `Realizado em 2026`) + valor grande em `money-value whitespace-nowrap` (`+R$ X,XX` em `text-semantic-positive` quando `> 0`, ou `R$ 0,00` em `text-text-secondary` quando `0`);
    - Subtítulo discreto de referência CDI: `CDI 14,15% a.a. · líquido de IR` (sinalizando `CDI em cache` quando `cdi.isFallback`);
    - Linha 2 colunas (`bg-surface-subtle rounded-control`, mesmo padrão visual de `Reservado` / `Livre para sacar` em `bills_pocket`):
      - **`Projeção mensal`** → `+{formatCentsToBRL(projected.nextMonthCents)}/mês`
      - **`Projeção 12 meses`** → `+{formatCentsToBRL(projected.next12MonthsCents)}`
  - **`<CardDivider />` + Decomposição por caixinha:**
    - Unifica as caixinhas presentes em `realized.byAccount` (com valor no período selecionado `> 0` ou no ano) e `projected.byAccount`:
      - Cada linha mostra nome da caixinha + badge compacto (`100% CDI`, ou `Arquivada` quando `isArchived`), valor realizado no período à direita (`money-value whitespace-nowrap`) e metadados em 1 linha limpa (`Proj. +R$ X/mês · +R$ Y/12m · IR 22,5%` quando elegível a CDI).
      - Clicar em uma caixinha ativa abre o `AccountActionsSheet` daquela caixinha (permitindo acionar `Lançar rendimento` ou editar `% CDI` em 1 toque). Caixinhas arquivadas permanecem somente informativas.
    - **Estados vazios:**
      - Sem rendimentos no período selecionado, mas com projeções CDI ativas: mantém KPIs e lista de projeções por caixinha visíveis, exibindo aviso compacto `"Nenhum rendimento registrado em <Mês/Ano>."`;
      - Sem rendimentos no ano e sem caixinhas com `% CDI`: exibe bloco vazio enxuto com CTA direto (`"Criar caixinha"` se `billsPocket` + `pockets` estiverem vazios, ou `"Lançar rendimento"` / toque na caixinha).
- **Padronização de rótulo da `bills_pocket` em `/carteira` (ajuste aprovado pelo decisor humano):**
  - Na decomposição do card `Patrimônio total` ([`wallet-page.tsx`](../../src/web/features/wallet/wallet-page.tsx), linha 307), atualizar o rótulo de `'Caixinha Contas'` para **`'Caixinha de Contas'`**;
  - No cabeçalho do card da `bills_pocket` e na decomposição do card **Rendimentos da carteira**, normalizar o nome exibido para **`Caixinha de Contas`** quando o nome cadastrado for apenas o genérico `"Contas"` (ignorando maiúsculas/espaços), preservando nomes customizados mais específicos.

---

## 6. Critérios Objetivos de Aceitação

- [x] **Specs normativas atualizadas e aprovadas antes do código:** `PRD-002` (`BR-003`, `BR-009`, `BR-013`), `PRD-003` (`REQ-007`, `REQ-015`), `UX-002` (`UX-SCR-003`) e `CTR-001` (Seção 2.3) atualizadas e validadas com `python3 scripts/validate-docs.py --strict-approved` + revisão `doc-guardian`.
- [x] **Cálculo realizado (mês e ano em `America/Sao_Paulo`):** `GET /api/v1/wallet` retorna `yields.realized.monthCents`, `yields.realized.yearCents` e `yields.realized.byAccount` exclusivamente a partir de `transactions` com `kind = 'yield'` e `status = 'paid'`, respeitando fronteira de virada de mês/ano em `America/Sao_Paulo` e preservando histórico realizado de caixinhas arquivadas no período.
- [x] **Projeção líquida agregada e por caixinha (`BR-009`):** `yields.projected.nextMonthCents` e `yields.projected.next12MonthsCents` somam exatamente (ao centavo) as projeções líquidas de todas as caixinhas ativas com `% CDI` configurado — incluindo `goal_pocket`, `emergency_reserve` e `bills_pocket` com CDI — respeitando taxa CDI vigente cacheada e alíquota regressiva de IR individual de cada caixinha (desconsiderando contas `operational`, arquivadas e caixinhas sem `% CDI` ou com saldo `<= 0`).
- [x] **Desempenho e somente-leitura (`NFR-PERF-001`):** `GET /api/v1/wallet` não executa nenhuma escrita SQL, mantém consulta SARGable sobre `idx_tx_paid_month` e responde dentro do orçamento `p95 ≤ 500 ms`.
- [x] **UX/UI Mobile (`390×844`) e Desktop (`1920×1080`):** card **Rendimentos da carteira** em `/carteira` permite alternar `Mês | Ano`, exibe realizado do período, projeção mensal, projeção 12 meses e decomposição por caixinha com **zero truncamento de valores monetários (`DS-TOK-006`)**, zero cards aninhados (`DS-COMP-004`), rótulo padronizado **`Caixinha de Contas`** na decomposição patrimonial e na exibição da `bills_pocket` (quando nomeada como `"Contas"`), e estado vazio claro quando não há rendimentos ou caixinhas CDI.
- [x] **Cobertura de testes de regressão:** testes unitários em `tests/unit/domain/cdi.test.ts`, testes de integração Postgres cobrindo mês/ano em `America/Sao_Paulo`, `bills_pocket`+`goal_pocket`+`emergency_reserve` e conta arquivada, testes de componente em `tests/components/features/wallet-page.test.tsx` e teste E2E Playwright (`390×844` e `1920×1080`) com auditoria `axe-core` WCAG 2.1 AA sem violações.
- [x] **4 portões do CI (`GOV-CI-001`) verdes** (`lint/typecheck`, `unit/component`, `integration Postgres`, `E2E + axe-core`).

---

## 7. Verificação e Fechamento

- **Data de verificação:** `2026-12-29`
- **Branch:** `feat/cr-016-wallet-yield-overview-and-projections`
- **Commits da entrega:**
  - `d8591b6` — `docs(cr-016): registrar CR-016 aprovado e atualizar especificações normativas PRD-002, PRD-003, UX-002 e CTR-001` (`doc-guardian` **APROVADO**)
  - `2362cbf` — `feat(wallet): consolidar rendimentos realizados e projeções líquidas em GET /api/v1/wallet (CR-016)` (`AGT-BE-001`)
  - `3cb3c63` — `feat(wallet): adicionar card Rendimentos da carteira e padronizar Caixinha de Contas em /carteira (CR-016)` (`AGT-FE-001`)
  - `9813aba` — `test(e2e): auditar Rendimentos da carteira e padronização Caixinha de Contas (CR-016)` (`AGT-QA-001`)
- **Evidências dos 4 portões do CI (`GOV-CI-001`):**
  - Documentação: `python3 scripts/validate-docs.py --strict-approved` — **PASS** (`29 documentos canônicos e 61 arquivos Markdown validados`).
  - Portão 1 (`typecheck` + `lint`): **PASS** (0 erros/avisos).
  - Portão 2 (`test:unit` + `test:components`): **PASS** (`95/95` unitários em 19 arquivos; `139/139` componentes em 24 arquivos com `axe-core`).
  - Portão 3 (`test:integration` PostgreSQL 16): **PASS** (`62/62` testes em 14 arquivos, incluindo `cr016-wallet-yield-overview.test.ts`).
  - Portão 4 (`build` + `test:e2e` Playwright `iphone-390` e `desktop-1920` + `axe-core` WCAG 2.1 AA): **PASS** (`167 passed, 1 skipped` na suíte completa; `18 passed` nos specs de carteira após ajuste do rótulo `Caixinha de Contas` em `wallet.spec.ts`; 0 violações críticas/sérias).
- **Parecer final `AGT-QA-001`:** **Aprovado** (0 defeitos bloqueantes).
