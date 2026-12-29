---
doc_id: CR-008
title: Determinismo temporal nos testes de componente do Extrato e de integração de Recorrências
status: verified
normative: false
owner_scope: change-management
change_level: 1
depends_on:
  - GOV-006
last_updated: 2026-12-29
---

# Solicitação de Mudança `CR-008` — Determinismo temporal nos testes de componente do Extrato e de integração de Recorrências

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** CI do GitHub Actions (`GOV-CI-001`) executado em `2026-12-29` na branch `fix/cr-007-extract-dashboard-accounting-parity` (reproduzido localmente na mesma data).
- **Veredito de origem (CR-007 vs. Pré-existente):** **Ambas as falhas são 100% pré-existentes na `main` e causadas por dependência do relógio real do sistema (`2026-12-29`). Nenhuma das duas é regressão do `CR-007`.**
- **Sintoma observado 1 — Job `2. Testes Unitarios e Componentes` (`npm run test:components`):**
  - Arquivo e linha: `tests/components/features/extract-and-transaction-sheet.test.tsx:271:19`
  - Teste: `renderiza extrato com badges de pendências, paginação por cursor e passa axe-core`
  - Erro exato: `TestingLibraryElementError: Found multiple elements with the text: Atrasada` (`getMultipleElementsFoundError`) na asserção `expect(screen.getByText('Atrasada')).toBeInTheDocument()`.
  - Evidência de pré-existência: `git diff main...HEAD -- tests/components/features/extract-and-transaction-sheet.test.tsx` confirma que o `CR-007` não alterou `TRANSACTIONS_FIXTURE` nem o caso de teste das linhas `225–281` (apenas adicionou novos testes ao final do arquivo a partir da linha `575`).
- **Sintoma observado 2 — Job `3. Integracao PostgreSQL 16 ACID` (`npm run test:integration`):**
  - Arquivo e linha: `tests/integration/mod005-planning.test.ts:733:43`
  - Teste: `Recorrencia no cartao de credito materializa compras nas faturas e limpa ao pausar`
  - Erro exato: `AssertionError: expected 2 to be greater than or equal to 3` na asserção `expect(recRes.body.materializedCount).toBeGreaterThanOrEqual(3)`.
  - Evidência de pré-existência: o arquivo `tests/integration/mod005-planning.test.ts` não foi modificado pelo `CR-007` (último commit no arquivo foi `c766b47` na `SLICE-4-BE`).
- **Comportamento esperado:** Os 4 portões do CI (`GOV-CI-001`) devem ser 100% determinísticos e passar em qualquer dia do calendário (incluindo dias 29, 30, 31, virada de mês, fevereiro e virada de ano), sem depender da data atual do relógio.

## 2. Causa-Raiz Comprovada no Código

### Falha 1 — Fixture com datas literais fixas (`2026-12-28` e `2026-12-30`) comparadas contra o relógio real (`getTodayInSaoPaulo()`)

1. Em `src/web/features/extract/extract-page.tsx:369`, o componente obtém a data atual real do sistema via `const todayIso = getTodayInSaoPaulo();` (em `2026-12-29`, retorna `'2026-12-29'`).
2. Em `src/web/features/extract/extract-page.tsx:136–142` (`getRowVisualState`), qualquer lançamento com `status === 'pending'` e `isOverdue(tx.dueDate, tx.status, todayIso)` (`dueDate < todayIso`) recebe `<Badge variant="danger">Atrasada</Badge>`. Esse comportamento de produção está correto.
3. Porém, em `tests/components/features/extract-and-transaction-sheet.test.tsx:97–198`, `TRANSACTIONS_FIXTURE` define datas literais em dezembro de 2026 sem congelar o relógio nem calcular datas relativas a `today`:
   - `TX_PENDING_1_ID` (`Aluguel Apartamento`, linha `132`): `status: 'pending'`, `dueDate: '2026-12-20'` → atrasado em `2026-12-28` e em `2026-12-29`.
   - `TX_INSTALLMENT_ID` (`Tênis Corrida`, linha `182`): `status: 'pending'`, `dueDate: '2026-12-28'` → em `2026-12-28` não era atrasado (`dueDate === todayIso`), mas a partir de `2026-12-29` passou a satisfazer `dueDate < todayIso`, renderizando um **segundo** badge `Atrasada` e quebrando `screen.getByText('Atrasada')` (linha `271`).
   - **Bomba-relógio iminente (`2026-12-31`):** `TX_PENDING_2_ID` (`Energia Elétrica Enel`, linha `157`) tem `status: 'pending'`, `dueDate: '2026-12-30'`, `coverageStatus: 'reserved'`. A partir de `2026-12-31`, `isOverdue` terá precedência sobre `coverageStatus === 'reserved'` (`extract-page.tsx:136–149`), o badge `Reservada` deixará de ser renderizado e a linha `272` (`expect(screen.getByText('Reservada')).toBeInTheDocument()`) também passará a falhar.

### Falha 2 — Clamp artificial `Math.min(..., 28)` em `expectedDay` combinado com `startDate: today` em dias 29/30/31

1. Em `tests/integration/mod005-planning.test.ts:701–702` e `727–728`:
   ```ts
   const today = getTodayInSaoPaulo(); // '2026-12-29'
   const todayDay = Math.min(Number(today.slice(8, 10)), 28); // Math.min(29, 28) = 28
   // ...
   expectedDay: todayDay, // 28
   startDate: today,      // '2026-12-29'
   ```
2. Ao chamar `POST /api/v1/recurrences`, `src/server/modules/planning/service.ts:1071` chama `materializeRecurrenceOccurrencesInTx` (`src/server/modules/planning/helpers.ts:217–227`), que delega a `generateRecurrenceOccurrences` (`src/domain/planning.ts:126–215`):
   - `resolveRecurrenceHorizonEndDate('2026-12-29', 60)` (`src/domain/planning.ts:112–120`):
     - `byDays = addDaysToIsoDate('2026-12-29', 60)` = `'2027-02-27'`;
     - `byMonths = addMonthsToIsoDate('2026-12-29', 2)` = `'2027-02-28'` (clamped para fevereiro de 2027);
     - `horizonEndDate = max('2027-02-27', '2027-02-28')` = `'2027-02-28'`.
   - No loop mensal (`src/domain/planning.ts:192–207`) com `expectedDay = 28` e `effectiveStart = '2026-12-29'`:
     - `2026-12`: `occDate = '2026-12-28'` → **excluída** pois `'2026-12-28' < '2026-12-29'` (`occDate >= effectiveStart` é `false`);
     - `2027-01`: `occDate = '2027-01-28'` → incluída (#1);
     - `2027-02`: `occDate = '2027-02-28'` → incluída (#2).
   - Resultado legítimo do domínio (`BR-011`): **`materializedCount = 2`**.
3. O motor de domínio (`src/domain/planning.ts`) está **100% correto**: uma recorrência com `expectedDay = 28` e `startDate = 2026-12-29` não pode gerar lançamento retroativo em `2026-12-28`. O defeito está exclusivamente no teste `mod005-planning.test.ts:702`, que fez `Math.min(Number(today.slice(8, 10)), 28)` — diferentemente dos outros dois testes do mesmo arquivo (`mod005-planning.test.ts:319` e `:457`), que usam `const todayDay = Number(today.slice(8, 10))` sem clamp e passaram normalmente em `2026-12-29` (pois `buildClampedIsoDate` em `src/domain/planning.ts:55–74` já aplica clamping seguro para meses curtos como fevereiro).

## 3. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 1 (Tático / Bug em testes)** — nenhuma linha de regra de negócio (`BR-*`), contrato de API (`CTR-*`), schema (`DB-*`) ou código de produção (`src/**`) precisa ser alterada.
- **Papéis da Onda 3 envolvidos:**
  - `AGT-FE-001` (ajuste em `tests/components/features/extract-and-transaction-sheet.test.tsx`);
  - `AGT-BE-001` (ajuste em `tests/integration/mod005-planning.test.ts`);
  - `AGT-QA-001` (verificação dos 4 portões do CI com simulação de datas limítrofes).
- **Módulos / Telas / Specs afetados:**
  - Apenas suítes de teste: `tests/components/features/extract-and-transaction-sheet.test.tsx` e `tests/integration/mod005-planning.test.ts`.
  - Nenhum impacto funcional em Desktop, Mobile iOS PWA, Offline ou A11y em produção.
- **Riscos de regressão:**
  - Em `extract-and-transaction-sheet.test.tsx`, usar `vi.useFakeTimers()` sem `shouldAdvanceTime: true` pode travar promessas do TanStack Query / `userEvent` / `axe-core`; portanto, a abordagem preferencial é construir as datas da fixture **relativamente a `getTodayInSaoPaulo()`** (via `addDaysToIsoDate`), preservando timers reais e garantindo determinismo perpétuo em qualquer data do ano.
  - Em `mod005-planning.test.ts`, remover o `Math.min(..., 28)` na linha `702` deve continuar garantindo `>= 3` ocorrências em dias 29, 30 e 31 (incluindo dezembro → fevereiro e janeiro → março, onde `resolveRecurrenceHorizonEndDate` + `buildClampedIsoDate` sempre entregam `M0`, `M+1` e `M+2`).

## 4. Proposta de Solução

### Decisão de Estratégia Git (Aprovada pelo Decisor Humano)

- **Decisão aprovada (`2026-12-29`):** Aplicar o commit do `CR-008` diretamente na branch atual (`fix/cr-007-extract-dashboard-accounting-parity`), mantendo rastreabilidade formal separada no registro `CR-008` e nos commits (`test: ... (CR-008)`).

### Alterações Técnicas Propostas (estritamente em `tests/**`)

1. **`tests/components/features/extract-and-transaction-sheet.test.tsx`:**
   - Substituir as datas literais sensíveis ao relógio em `TRANSACTIONS_FIXTURE` por datas relativas computadas a partir de `todayIso = getTodayInSaoPaulo()` usando `addDaysToIsoDate` de `@domain/date`:
     - `TX_PAID_ID` (`Supermercado Pão de Açúcar`, `paid`): `dueDate/paidDate/effectiveDate = addDaysToIsoDate(todayIso, -1)`.
     - `TX_PENDING_1_ID` (`Aluguel Apartamento`, `pending`, atrasado): `dueDate/effectiveDate = addDaysToIsoDate(todayIso, -5)` (sempre `< todayIso` → badge `Atrasada`).
     - `TX_PENDING_2_ID` (`Energia Elétrica Enel`, `pending`, `reserved`): `dueDate/effectiveDate = addDaysToIsoDate(todayIso, 2)` (sempre `> todayIso` → badge `Reservada`).
     - `TX_INSTALLMENT_ID` (`Tênis Corrida`, `pending`, não atrasado): `dueDate/effectiveDate = todayIso` ou `addDaysToIsoDate(todayIso, 1)` (sempre `>= todayIso` → badge `Pendente`, nunca colide com `Atrasada`).
   - Manter timers reais (evitando regressão com `userEvent`, React Query e `axe-core`).
2. **`tests/integration/mod005-planning.test.ts`:**
   - Na linha `702` do teste `Recorrencia no cartao de credito materializa compras nas faturas e limpa ao pausar`, alinhar ao padrão já usado nas linhas `319` e `457` do mesmo arquivo:
     - Trocar `const todayDay = Math.min(Number(today.slice(8, 10)), 28);` por `const todayDay = Number(today.slice(8, 10));`.
   - Assim, `expectedDay` sempre corresponde ao dia de `startDate: today`, garantindo que a ocorrência do mês corrente (`M0`) satisfaça `occDate >= effectiveStart` e que `materializedCount >= 3` (`M0`, `M+1`, `M+2`) seja válido em **todos os dias do ano** (1 a 31), inclusive nos dias 29, 30 e 31 e na transição dezembro → fevereiro.

## 5. Critérios Objetivos de Aceitação

- [x] `npm run test:components` passa 100% (todos os 21 arquivos / 102 testes verdes) em `2026-12-29`, sem erro `getMultipleElementsFoundError` em `tests/components/features/extract-and-transaction-sheet.test.tsx`.
- [x] `tests/components/features/extract-and-transaction-sheet.test.tsx` não contém datas literais de vencimento (`dueDate`) em `TRANSACTIONS_FIXTURE` que mudem de estado (`Pendente`/`Reservada` → `Atrasada`) com o passar dos dias (validado conceitualmente para `2026-12-29`, `2026-12-31` e `2027-01-01`).
- [x] `npm run test:integration` (incluindo `tests/integration/mod005-planning.test.ts:733`) passa 100% em PostgreSQL 16 ACID na data `2026-12-29` (dia 29) e em cenários de dias 30/31.
- [x] Nenhuma linha de `src/**`, `drizzle/**` ou contratos (`CTR-*`/`BR-*`) é alterada.
- [x] Os 4 portões do CI (`GOV-CI-001`) ficam 100% verdes sem violações `axe-core`.

## 6. Verificação e Fechamento

- **Data de fechamento:** `2026-12-29`
- **Branch:** `fix/cr-007-extract-dashboard-accounting-parity`
- **Commits do `CR-008`:**
  - `bb2ef70` (`AGT-BE-001`) — `test(integracao): remove clamp artificial de expectedDay em recorrência de cartão (CR-008)` (`tests/integration/mod005-planning.test.ts`)
  - `05affb4` (`AGT-FE-001`) — `test(componentes): torna datas de TRANSACTIONS_FIXTURE relativas a hoje no extrato (CR-008)` (`tests/components/features/extract-and-transaction-sheet.test.tsx`)
  - `fbd8a5f` (`AGT-QA-001`) — `test(e2e): torna vencimentos pendentes do mock do extrato relativos a hoje (CR-008)` (`tests/e2e/helpers/slice1-mock.ts`, ajuste complementar identificado durante a execução do Portão 4 em `2026-12-29`)
- **Parecer do `AGT-QA-001`:** **Aprovado** — todos os critérios da Seção 5 atendidos, zero alterações em `src/**`, `drizzle/**` ou contratos normativos, e determinismo validado para datas limítrofes (`2026-12-29`, `2026-12-30`, `2026-12-31`, `2027-01-29/30/31`, `2028-01-31` bissexto e `2028-12-31`).
- **Evidências dos 4 portões do CI (`GOV-CI-001`):**
  - **Portão 1:** `python3 scripts/validate-docs.py --strict-approved` (**PASS**), `npm run typecheck` (**PASS**, exit 0), `npm run lint` (**PASS**, exit 0).
  - **Portão 2:** `npm run test:unit` (**PASS**, 19/19 arquivos, 87/87 testes), `npm run test:components` (**PASS**, 21/21 arquivos, 102/102 testes, incluindo `axe-core`).
  - **Portão 3:** `npm run test:integration` em PostgreSQL 16 ACID (**PASS**, 10/10 arquivos, 43/43 testes, incluindo `mod005-planning.test.ts` 6/6).
  - **Portão 4:** `npm run build` (**PASS**, Worker SSR + Client bundle) e `npm run test:e2e` Playwright em `iphone-390` (`390×844`) e `desktop-1920` (`1920×1080`) com `axe-core` WCAG 2.1 AA (**PASS**, `123 passed`, `1 skipped`, `0 failed`).
