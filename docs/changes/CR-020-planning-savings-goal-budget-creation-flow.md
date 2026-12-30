---
doc_id: CR-020
title: Permitir criação de Meta de Dinheiro Guardado a partir do fluxo principal e estado vazio em /planejar
status: verified
normative: false
owner_scope: change-management
change_level: 1
depends_on:
  - GOV-006
  - PRD-002
  - PRD-003
  - UX-002
  - DS-002
  - CTR-001
last_updated: 2026-12-30
---

# Solicitação de Mudança `CR-020` — Permitir criação de Meta de Dinheiro Guardado a partir do fluxo principal e estado vazio em `/planejar`

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** `/planejar` (aba `Orçamentos`) e reflexo em `/painel` (*Resumo Mensal & Meta de Aporte*), em iPhone PWA (`390×844`) e Desktop (`1920×1080`).
- **Sintoma observado:**
  1. Na aba `Orçamentos` de `/planejar`, o estado vazio orienta: *"Defina tetos de despesas por categoria ou metas mensais de dinheiro guardado."*, porém tanto o CTA do estado vazio (`Criar primeiro teto`) quanto o botão principal no topo da aba (`+ Teto`) abrem a folha `BudgetSheet` restrita exclusivamente a **Teto de despesa (`expense_cap`)**.
  2. Dentro de `BudgetSheet`, não existe seletor para alternar entre **Teto de despesa (`expense_cap`)** e **Meta mensal de dinheiro guardado (`savings_goal`)**.
  3. Como o card que exibe a seção `Metas de dinheiro guardado` e seu botão `+ Meta` só é renderizado quando já existe ao menos 1 orçamento cadastrado, um usuário sem orçamentos fica **impedido de criar uma Meta de dinheiro guardado** sem antes criar um Teto de despesa artificial.
  4. Adicionalmente, na inspeção do reflexo no `/painel`, constatou-se que o backend do Dashboard (`MOD-006`) ainda não popula o campo `monthlySummary.savingsGoalProgress`, embora o contrato (`CTR-001`) e o componente visual do `/painel` já estejam prontos para renderizá-lo.
- **Comportamento esperado:**
  - Conforme `PRD-002` (`BR-010`), `PRD-003` (`REQ-011`), `UX-002` (`UX-SCR-004`, `UX-SCR-001`), `DS-002` (`DS-COMP-005`, `DS-COMP-007`, `DS-COMP-008`) e `docs/design/prototypes/05-planning.html`, o usuário deve conseguir criar **Tetos de Despesa (`expense_cap`)** e **Metas de Dinheiro Guardado (`savings_goal`)** livremente a partir do estado vazio e do fluxo principal da aba `Orçamentos`, com separação visual por divisor *hairline* (`DS-TOK-005`), barra em `semantic.positive` para metas e reflexo consistente na faixa `Meta de aporte` do `/painel`.

---

## 2. Causa-Raiz Comprovada no Código

### 2.1. Backend, Domínio e API de `/api/v1/budgets` já suportam integralmente `savings_goal`
- [`src/domain/planning.ts`](../../src/domain/planning.ts) (linhas `15–16`, `272–303`, `360–384`): define `BUDGET_KINDS = ['expense_cap', 'savings_goal']`, `calculateBudgetTargetCents` e `calculateSavingsGoalProgress`.
- [`src/domain/contracts/planning.ts`](../../src/domain/contracts/planning.ts) (linhas `333–376`): `createBudgetSchema` aceita `budgetKind: 'savings_goal'` com `targetAccountId` opcional (caixinha específica ou `null` para todas as caixinhas elegíveis) e impede `categoryId` para `savings_goal`.
- [`src/server/db/schema/planning.ts`](../../src/server/db/schema/planning.ts) (linha `110`): constraint de banco já valida `savings_goal` com `category_id IS NULL`.
- [`src/server/modules/planning/service.ts`](../../src/server/modules/planning/service.ts) (linhas `517–575`, `670–769`, `771–909`, `912–970`): `createBudget`, `updateBudget`, `deleteBudget` e `attachProgressToBudgetDto` implementam integralmente o CRUD idempotente e o cálculo mensal de progresso de `savings_goal` (aportes consolidados em `goal_pocket` e `emergency_reserve`).
- [`src/server/app.ts`](../../src/server/app.ts) (linhas `452–476`): expõe `GET/POST/PATCH/DELETE /api/v1/budgets`.
- [`src/web/features/planning/use-planning.ts`](../../src/web/features/planning/use-planning.ts) (linhas `65–75`, `123–167`): mutations de budget já consomem a API e invalidam `['planning']` e `['dashboard']`.

### 2.2. Bloqueio localizado exclusivamente na UI de `/planejar`
1. **Botão principal da aba travado em `expense_cap`** — [`src/web/features/planning/planning-page.tsx`](../../src/web/features/planning/planning-page.tsx) (linhas `223–238`, `280–289`):
   - `handlePrimaryAdd()` executa `openNewBudget('expense_cap')` quando `activeTab === 'budgets'`;
   - `primaryAddLabel` exibe `'Teto'` (`+ Teto`), ignorando `savings_goal`.
2. **Estado vazio travado em `expense_cap` e ocultando `+ Meta`** — [`src/web/features/planning/planning-page.tsx`](../../src/web/features/planning/planning-page.tsx) (linhas `541–549` vs. `550–735`):
   - Quando `expenseCaps.length === 0 && savingsGoals.length === 0`, a tela renderiza `<ScreenStateView state="empty" emptyActionLabel="Criar primeiro teto" onEmptyAction={() => openNewBudget('expense_cap')} />`.
   - O `<Card>` que contém as seções `Tetos de despesas` (`+ Teto`, linhas `557–566`) e `Metas de dinheiro guardado` (`+ Meta`, linhas `661–670`) só é montado no ramo `else` (quando já existe ao menos 1 orçamento). Assim, no estado vazio o botão `+ Meta` sequer existe no DOM.
3. **Formulário `BudgetSheet` sem seletor de tipo (`budgetKind`)** — [`src/web/features/planning/budget-sheet.tsx`](../../src/web/features/planning/budget-sheet.tsx) (linhas `76–77`, `325–355`):
   - `const budgetKind: BudgetKind = budget?.budgetKind ?? initialKind;`
   - Não há estado local nem `SegmentedControl` permitindo escolher entre `Teto de despesa` e `Meta de dinheiro guardado` na criação.
4. **Lacuna na cobertura E2E que permitiu o bug passar** — [`tests/e2e/planning.spec.ts`](../../tests/e2e/planning.spec.ts) (linhas `237–333`):
   - O teste existente parte de dados pré-populados (3 barras já renderizadas) e clica no botão `+ Meta` interno do card (linha `293`), nunca exercitando a criação de `savings_goal` a partir do estado vazio ou do botão principal da aba.

### 2.3. Achado complementar no reflexo do `/painel` (`MOD-006`)
- O contrato [`src/domain/contracts/dashboard.ts`](../../src/domain/contracts/dashboard.ts) (linhas `105–123`) já define `monthlySummary.savingsGoalProgress?: { targetCents, achievedCents, percentBps }`.
- A UI [`src/web/features/dashboard/dashboard-page.tsx`](../../src/web/features/dashboard/dashboard-page.tsx) (linhas `714–748`) já renderiza a faixa compacta **`Meta de aporte`** no rodapé do card *Resumo Mensal*, separada por `<CardDivider />`, com `<Badge variant="positive">` e `<ProgressBar variant="goal" />` (`semantic.positive`).
- Entretanto, [`src/server/modules/dashboard/service.ts`](../../src/server/modules/dashboard/service.ts) (linhas `754–766`) ainda **não popula `monthlySummary.savingsGoalProgress`** (resquício da Fatia 2 anterior à entrega de `MOD-005`, registrado em [`tests/integration/mod006-dashboard.test.ts`](../../tests/integration/mod006-dashboard.test.ts) linhas `376–378`). Sem conectar esse campo, uma meta criada em `/planejar` não aparece na faixa `Meta de aporte` do `/painel`.

---

## 3. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 1 (Tático / Bug)** — não altera regras de negócio (`BR-010`), requisitos (`REQ-011`), contratos públicos (`CTR-001`) nem schema de banco (`DB-001`).
- **Papéis da Onda 3 envolvidos:**
  - `AGT-FE-001`: atualização de `BudgetSheet`, `PlanningPage` e testes de componente (`tests/components/features/planning-page.test.tsx`);
  - `AGT-BE-001`: conexão de `monthlySummary.savingsGoalProgress` em `src/server/modules/dashboard/service.ts` + teste de integração em `tests/integration/mod006-dashboard.test.ts` (sem alterar contratos);
  - `AGT-QA-001`: novos cenários E2E em `tests/e2e/planning.spec.ts` (criação de `savings_goal` a partir do estado vazio e via botão principal em `390×844` e `1920×1080`, com validação `axe-core` WCAG 2.1 AA).
  - *Nota:* `AGT-UI-001` **não** é necessário — `SegmentedControl`, `CardDivider` (`border-border-hairline`), `ProgressBar` (`variant="goal"` em `semantic.positive`, verificado em `src/web/components/ui/progress.tsx:33–34`) e `ScreenStateView` já atendem 100% a `DS-001`/`DS-002`.
- **Módulos / Telas / Superfícies afetados:**
  - **Estado vazio de `/planejar` (aba `Orçamentos`):** mantém 1 CTA primário (`DS-COMP-008`), trocando `Criar primeiro teto` por `Criar orçamento` (abrindo `BudgetSheet` com seletor de tipo no topo).
  - **Botão principal da aba `Orçamentos`:** troca `+ Teto` por `+ Orçamento` (paralelo a `+ Recorrência` e `+ Categoria`), abrindo `BudgetSheet` com seletor de tipo. Os atalhos internos `+ Teto` e `+ Meta` dentro do card permanecem preservados para criação direta em 1 toque quando já houver orçamentos.
  - **Formulário `BudgetSheet` (criação vs. edição):**
    - Na **criação**, expõe `SegmentedControl` no topo (`Teto de despesa` | `Meta de aporte`) sincronizado com `initialKind`, alternando dinamicamente título, descrição, seletor de alvo (`Categoria` vs. `Caixinha alvo`), rótulo do valor (`Limite mensal` vs. `Meta mensal`) e padrão percentual (`10%` vs. `15%` enquanto não editado).
    - Na **edição**, o tipo permanece fixo (`budget.budgetKind`), preservando a integridade de `updateBudgetSchema` (`src/domain/contracts/planning.ts:380–405`) e da constraint de banco.
  - **Separação visual e barras (`DS-TOK-005`, `DS-COMP-005`):** quando existir apenas `savings_goal` (0 tetos), o `<Card>` já renderiza a seção `Tetos de despesas` com mensagem neutra + `+ Teto`, o divisor *hairline* `<CardDivider />` e a seção `Metas de dinheiro guardado` com barra verde `semantic.positive` (`ProgressBar variant="goal"`).
  - **Reflexo no `/painel` (`UX-SCR-001`):** ao popular `monthlySummary.savingsGoalProgress` em `MOD-006` para `scope !== 'business'` quando houver ao menos uma `savings_goal` ativa com alvo resolvido `> 0`, a faixa compacta `Meta de aporte` passa a aparecer automaticamente no rodapé do card *Resumo Mensal* (ocultando-se automaticamente no escopo `Comercial` e quando não houver meta ativa).
  - **Mobile `390px`, Desktop `1920px`, Offline e A11y:** o `SegmentedControl` de 2 opções (`Teto de despesa` | `Meta de aporte`) com `fullWidth` respeita contenção horizontal (`DS-COMP-007`), tipografia `≥ 12px` (`DS-TOK-006`), alvos `≥ 44×44px` no mobile e navegação por setas/teclado (`DS-A11Y-001`).
- **Riscos de regressão:**
  1. Seletores de testes existentes em `tests/e2e/planning.spec.ts` (linhas `98` e `254`) que buscam `button` com nome `Teto` no topo da aba precisam ser atualizados para o novo rótulo `+ Orçamento` (mantendo a cobertura dos botões internos `+ Teto` e `+ Meta`).
  2. Ao alternar `budgetKind` dentro de `BudgetSheet`, garantir que `categoryId` seja enviado como `null` para `savings_goal` e `targetAccountId` como `null` para `expense_cap` (evitando erro `400 VALIDATION_ERROR` no `createBudgetSchema`).
  3. No cálculo de `monthlySummary.savingsGoalProgress` em `MOD-006`, garantir que quando não houver `savings_goal` ativa (ou quando `scope === 'business'`), o campo permaneça `undefined` (preservando a asserção existente em `tests/integration/mod006-dashboard.test.ts:378`).

---

## 4. Proposta de Solução

### Abordagem Recomendada (Unificada, fiel a `DS-COMP-007` e `DS-COMP-008`)

1. **Seletor de tipo na criação dentro de `BudgetSheet` (`src/web/features/planning/budget-sheet.tsx`):**
   - Substituir `const budgetKind = budget?.budgetKind ?? initialKind` por estado local `selectedKind` inicializado com `budget?.budgetKind ?? initialKind` ao abrir o sheet.
   - Quando `!isEditing`, renderizar no topo do `<form>` um `<SegmentedControl label="Tipo de orçamento" ... fullWidth />` com duas opções:
     - `expense_cap` → **`Teto de despesa`**
     - `savings_goal` → **`Meta de aporte`**
   - Ao alternar o tipo durante a criação, limpar `valueError`/`formError` e atualizar o `percentText` padrão (`10` para `expense_cap`, `15` para `savings_goal`) apenas se o usuário ainda estiver no valor padrão intocado.
   - Manter o envio estritamente higienizado (`categoryId: null` quando `savings_goal`; `targetAccountId: null` quando `expense_cap`).
   - Quando `isEditing === true`, não exibir o seletor de tipo (mantendo `budget.budgetKind` imutável).

2. **Fluxo principal e estado vazio em `PlanningPage` (`src/web/features/planning/planning-page.tsx`):**
   - Em `primaryAddLabel` (`activeTab === 'budgets'`), alterar `'Teto'` para **`'Orçamento'`** (`+ Orçamento`), abrindo `BudgetSheet` com `initialKind="expense_cap"` e seletor de tipo visível no topo.
   - No estado vazio da aba `Orçamentos` (`expenseCaps.length === 0 && savingsGoals.length === 0`), alterar `emptyActionLabel` de `'Criar primeiro teto'` para **`'Criar orçamento'`** (1 CTA primário conforme `DS-COMP-008`), abrindo `BudgetSheet` onde o usuário escolhe livremente entre `Teto de despesa` e `Meta de aporte`.
   - Preservar integralmente os cabeçalhos internos do card (`Tetos de despesas` com `+ Teto` → `initialKind="expense_cap"`; divisor *hairline* `<CardDivider />`; `Metas de dinheiro guardado` com `+ Meta` → `initialKind="savings_goal"` e `ProgressBar variant="goal"` em `semantic.positive`).

3. **Conexão do reflexo no `/painel` (`src/server/modules/dashboard/service.ts`):**
   - Quando `scope !== 'business'`, consultar as `savings_goal` ativas do usuário aplicáveis ao escopo (`scope === 'all'` inclui `all` e `personal`; `scope === 'personal'` inclui `all` e `personal`), resolver o alvo mensal (`calculateBudgetTargetCents` com base na receita mensal prevista do escopo) e os aportes consolidados no mês em `goal_pocket`/`emergency_reserve` (reutilizando a mesma regra canônica de `BR-010` / `MOD-005`).
   - Quando houver ao menos 1 meta ativa com `resolvedTargetCents > 0`, popular `monthlySummary.savingsGoalProgress = { targetCents, achievedCents, percentBps }` (agregando metas ativas sem dupla contagem de aportes quando houver meta global + específica, ou somando metas distintas por caixinha conforme regra de `BR-010`). Caso contrário (ou quando `scope === 'business'`), omitir `savingsGoalProgress` (`undefined`).

### Alternativa avaliada e descartada
- *Dois botões dedicados no cabeçalho da aba (`+ Teto` e `+ Meta`) e dois CTAs no estado vazio:* aumenta a poluição horizontal em `390px` na barra de sub-abas, diverge do padrão `DS-COMP-008` (1 CTA primário no estado vazio) e ainda impediria alternar o tipo caso o usuário abrisse o botão errado por engano. A abordagem recomendada com `SegmentedControl` no `BudgetSheet` é mais limpa, espelha o padrão já adotado em `RecurrenceSheet` (`Despesa fixa | Entrada recorrente`) e mantém os atalhos diretos `+ Teto` e `+ Meta` dentro do card quando há dados.

---

## 5. Critérios Objetivos de Aceitação

- [x] **Criação a partir do estado vazio (`/planejar` → `Orçamentos`):** sem nenhum orçamento cadastrado, clicar em `Criar orçamento` (ou no botão `+ Orçamento` do topo) abre `BudgetSheet` exibindo o seletor `Teto de despesa | Meta de aporte`.
- [x] **Criação de `savings_goal` (fixo e `%`):** ao selecionar `Meta de aporte`, o formulário exibe `Caixinha alvo`, oculta `Categoria`, ajusta título/rótulo (`Nova meta de dinheiro guardado` / `Meta mensal`) e persiste via `POST /api/v1/budgets` com `budgetKind: 'savings_goal'` e `categoryId: null`.
- [x] **Renderização com 0 tetos e ≥ 1 meta (`DS-TOK-005`, `DS-COMP-005`):** após criar a primeira meta a partir do estado vazio, a aba exibe o card com a seção `Tetos de despesas` (mensagem vazia + botão `+ Teto`), divisor *hairline* (`CardDivider`) e seção `Metas de dinheiro guardado` com a meta criada e barra de progresso verde (`variant="goal"`, `semantic.positive`), sem truncamento monetário (`DS-TOK-006`).
- [x] **Edição preservada:** ao abrir uma meta ou teto existente para edição, o tipo não é alterado e salvar/excluir (*hold-to-delete*) continua funcionando sem regressão.
- [x] **Reflexo no `/painel` (`UX-SCR-001`):** havendo meta de dinheiro guardado ativa, `/painel` exibe a faixa `Meta de aporte` no rodapé do card *Resumo Mensal* (separada por divisor *hairline*, com barra `semantic.positive`), e a oculta automaticamente no escopo `Comercial` ou quando não houver meta ativa.
- [x] **Testes automatizados (componente, integração e E2E):**
  - Teste de componente em `tests/components/features/planning-page.test.tsx` cobrindo alternância de tipo no `BudgetSheet` e criação a partir do estado vazio;
  - Teste de integração Postgres em `tests/integration/mod006-dashboard.test.ts` validando `monthlySummary.savingsGoalProgress` com meta ativa e ocultação em `scope=business`;
  - Teste E2E em `tests/e2e/planning.spec.ts` criando uma **Meta de dinheiro guardado** a partir do estado vazio em `iphone-390` (`390×844`, alvos `≥ 44×44px`, sem overflow horizontal) e `desktop-1920` (`1920×1080`), validando `axe-core` WCAG 2.1 AA com 0 violações.
- [x] **4 portões do CI (`GOV-CI-001`) verdes:** `typecheck` + `lint`, unitários + componentes, integração Postgres e E2E Playwright (`390px` + Desktop) sem violações `axe-core`.

---

## 6. Verificação e Fechamento

- **Branch de entrega:** `fix/cr-020-planning-savings-goal-flow`
- **Parecer `AGT-QA-001`:** **Aprovado** (0 defeitos)
- **Commits auditados:**
  - `162edf1` — `docs(cr): registrar CR-020 aprovado para criação de meta de aporte em /planejar`
  - `244a6a5` (`AGT-BE-001`) — `feat(dashboard): conectar monthlySummary.savingsGoalProgress em MOD-006 (CR-020)`
  - `0f47be4` (`AGT-FE-001`) — `feat(planning): permitir criação de meta de aporte no fluxo principal e estado vazio (CR-020)`
  - `1135b7f` (`AGT-QA-001`) — `test(e2e): cobrir criação de meta de aporte a partir do estado vazio e reflexo no painel (CR-020)`
- **Evidências dos 4 portões do CI (`GOV-CI-001`):**
  - `python3 scripts/validate-docs.py --strict-approved`: **Passou** (`29` documentos canônicos e `65` arquivos Markdown)
  - `npm run typecheck` + `npm run lint`: **Passou** (0 erros/warnings)
  - `npm run test:unit`: **Passou** (`19/19` arquivos, `97/97` testes)
  - `npm run test:components`: **Passou** (`25/25` arquivos, `152/152` testes — incluindo `8/8` em `tests/components/features/planning-page.test.tsx`)
  - `npm run test:integration` (PostgreSQL 16): **Passou** (`14/14` arquivos, `63/63` testes — incluindo `4/4` em `tests/integration/mod006-dashboard.test.ts`)
  - `npm run build`: **Passou** (Worker + Client)
  - `npm run test:e2e`: **Passou** (`179 passed`, `1 skipped`, `0 failed`; `tests/e2e/planning.spec.ts`: `14 passed` em `iphone-390` e `desktop-1920`, `axe-core` WCAG 2.1 AA com `0` violações críticas/sérias/moderadas)
