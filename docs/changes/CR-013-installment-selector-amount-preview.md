---
doc_id: CR-013
title: Exibição do Valor da Parcela em 2 Colunas no Seletor de Parcelamento do Cartão de Crédito
status: verified
normative: false
owner_scope: change-management
change_level: 1
depends_on:
  - GOV-006
  - PRD-002
  - DS-001
  - DS-002
  - UX-002
last_updated: 2026-12-29
---

# Solicitação de Mudança `CR-013` — Exibição do Valor da Parcela em 2 Colunas no Seletor de Parcelamento do Cartão de Crédito

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** Fluxo único de lançamento de despesa (`TransactionSheet` — `UX-SCR-002`), acessado pelo botão global `+` (`/painel`, `/extrato`, etc.) e pelo atalho `Compra` em `/carteira/cartoes`, em Mobile iOS PWA (`390×844`) e Desktop (`≥ 1024px`).
- **Sintoma observado:**
  1. Ao preencher o valor de uma despesa no cartão de crédito e abrir o seletor **`Parcelas`**, todas as opções são exibidas apenas com rótulos estáticos secos (`À vista (1x)`, `2x`, `3x`, `4x`, `5x`, `6x`, `8x`, `10x`, `12x`, `18x`, `24x`), sem indicar quanto custará cada parcela.
  2. O usuário só descobre o valor de cada parcela **após** escolher uma opção `> 1` e fechar o menu, por meio do banner auxiliar inferior (`installmentPreview`). Para comparar `3x` vs. `6x` vs. `10x` vs. `12x`, precisa abrir e fechar o seletor repetidamente ou calcular mentalmente.
- **Comportamento esperado (validado em protótipo pelo decisor humano):**
  1. Sempre que o campo `Valor` estiver preenchido (`amountCents > 0`) e divisível em centavos para a quantidade `N` (`amountCents >= N`), o seletor **`Parcelas`** exibe cada opção em **2 colunas alinhadas**: rótulo da parcela à esquerda (`À vista (1x)`, `2x`, `3x`, `4x`, …) e **valor único da parcela** (`R$ X,XX`) alinhado à direita em `tabular-nums`, facilitando a comparação vertical imediata.
  2. O cálculo segue estritamente `BR-008` (`PRD-002`, via `splitInstallmentsCents` em `src/domain/ledger.ts`): a coluna direita exibe o valor base da parcela (`restCents`, sem poluir cada linha do dropdown com `(1ª R$ X,XX)`), enquanto o banner `role="status"` (`installmentPreview`) imediatamente abaixo do seletor mantém o detalhamento explícito da diferença de centavos na **1ª parcela** (`1ª parcela: R$ 33,34 · demais 2x de R$ 33,33`) sempre que a divisão não for exata.
  3. Todos os valores exibidos no gatilho (*trigger*) e na lista aberta respeitam `DS-TOK-006` (`font-variant-numeric: tabular-nums lining-nums` e **proibição absoluta de `text-overflow: ellipsis`** ou corte de dígitos monetários), mesmo em iPhone `390px` e com valores altos.

---

## 2. Causa-Raiz Comprovada no Código

Inspeção estritamente somente-leitura realizada nos arquivos reais do repositório:

1. **Opções de parcelamento estáticas em `src/web/features/transactions/transaction-sheet.tsx`:**
   - **Linhas 75–87 (`INSTALLMENT_OPTIONS`):** lista constante e imutável com 11 opções (`1`, `2`, `3`, `4`, `5`, `6`, `8`, `10`, `12`, `18`, `24`), contendo exclusivamente strings fixas (`'À vista (1x)'`, `'2x'`, `'3x'`, …) desconectadas do estado `amountCents` (linha 137).
   - **Linhas 289–308 (`installmentPreview`):** já importa e utiliza a função canônica de domínio `splitInstallmentsCents(amountCents, parsedInstallments)` (`src/domain/ledger.ts`, linha 8), mas calcula o rateio **apenas para a opção atualmente selecionada** e apenas quando `parsedInstallments > 1 && amountCents >= parsedInstallments`, exibindo o resultado no bloco `role="status"` das **linhas 800–825**.
   - **Linhas 769–798 (grade do seletor `Parcelas`):**
     - O `<Select label="Parcelas" ... options={INSTALLMENT_OPTIONS} />` (linhas 790–796) é renderizado dentro de `<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">` (linha 769).
     - No fluxo de cartão (`isCardFlow === true`), o seletor irmão `Status` é omitido (linha 770: `{!isCardFlow ? (...) : null}`), porém a grade mantém `sm:grid-cols-2`. Em Desktop (`SheetContent` com `lg:max-w-[460px]` e `lg:p-5`, largura interna útil de `420px`, conforme `src/web/components/ui/dialog.tsx:56`), o seletor de `Parcelas` fica artificialmente espremido em metade da linha (`~204px`), deixando a outra coluna vazia.
     - Nota de compartilhamento de fluxo (linha 789): o mesmo `<Select label="Parcelas" />` também é exibido para despesas pendentes em conta (`kind === 'expense' && status === 'pending'`), onde divide a linha com `Status` em viewports `sm:` ou maiores.
2. **Função canônica de divisão em centavos em `src/domain/ledger.ts`:**
   - **Linhas 280–310 (`splitInstallmentsCents`):** implementa fielmente `BR-008` (`base = Math.floor(total / installmentTotal)`, `remainder = total % installmentTotal`, `idx === 0 ? base + remainder : base`).
   - **Pré-condições importantes (linhas 284 e 293–299):** lança `AppError('VALIDATION_ERROR')` se `totalAmountCents <= 0` ou se `totalAmountCents < installmentTotal` (ex.: `R$ 0,05` dividido em `12x`). Qualquer uso na UI para montar a lista de opções precisa respeitar a guarda `amountCents >= count` antes de invocar `splitInstallmentsCents`.
3. **Componente base `Select` em `src/web/components/ui/select.tsx`:**
   - **Linhas 6–10 (`SelectOption`):** suporta apenas `{ value: string; label: string; disabled?: boolean }`, sem slot secundário alinhado à direita (`secondaryLabel`) para exibição tabular em 2 colunas.
   - **Linhas 53–68 (`SelectPrimitive.Trigger`):** usa `min-h-11 px-3 text-sm font-medium` sem `tabular-nums`, sem suporte ao valor secundário alinhado à direita e com `<ChevronDownIcon>` (linha 66) sem `shrink-0`.
   - **Linhas 71–99 (`SelectPrimitive.Content` e `SelectPrimitive.Item`):**
     - `Content` usa `min-w-[var(--radix-select-trigger-width)]` (linha 75) sem `max-w-[calc(100vw-2rem)]` para blindar o menu contra transbordo lateral em `390px`.
     - `Item` (linhas 81–96) não reserva largura fixa para o `ItemIndicator` (`CheckIcon`), o que desalinharia uma coluna direita de valores monetários entre o item selecionado e os demais itens.
     - Em `src/web/styles/tokens.css` (linhas 235–246), `.tabular-nums` (`font-variant-numeric: tabular-nums lining-nums`) e `.money-value` (`white-space: nowrap; overflow: visible; text-overflow: clip`) já estão prontos para consumo, porém ainda não são aplicados no `Select`.

---

## 3. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 1 (Tático / Melhoria de UX)** — não altera regras contábeis (`BR-001`–`BR-013`), não altera contratos de API (`CTR-001`), não altera esquema de banco (`DB-001`) e não cria novos tokens ou desvios de `DS-001`/`DS-002`.
- **Papéis da Onda 3 envolvidos:**
  1. **`AGT-UI-001`** (`src/web/components/ui/select.tsx` e `tests/components/ui/overlays-and-controls.test.tsx`): suporte opcional e retrocompatível a `secondaryLabel?: string` em `SelectOption` e `tabularNums?: boolean` em `SelectProps`, layout em 2 colunas alinhadas (tanto na lista aberta quanto no Trigger fechado) com slot reservado para `ItemIndicator`, `max-w-[calc(100vw-2rem)]` no `Content`, `min-h-11` nos itens e garantia de zero `text-overflow: ellipsis` em valores monetários.
  2. **`AGT-FE-001`** (`src/web/features/transactions/transaction-sheet.tsx` e `tests/components/features/cards-page.test.tsx`): geração dinâmica memoizada das opções de parcelamento via `splitInstallmentsCents` preenchendo `secondaryLabel`, expansão do campo `Parcelas` para largura total quando `isCardFlow` for verdadeiro e atualização dos testes de componente.
  3. **`AGT-QA-001`** (`tests/e2e/cards.spec.ts`): validação E2E em Mobile (`390×844`) e Desktop (`1920×1080`), auditoria `axe-core` WCAG 2.1 AA com o dropdown aberto e fechado, e verificação de zero overflow horizontal e zero truncamento.
  *(Não envolve `AGT-BE-001`: `splitInstallmentsCents` em `src/domain/ledger.ts` já é puro, exportado e coberto por testes unitários em `tests/unit/domain/ledger.test.ts:253-255`.)*

### Módulos, Superfícies e Casos de Borda Afetados

| Dimensão / Caso de Borda | Comportamento Exigido / Impacto |
| :--- | :--- |
| **Valor `R$ 0,00` (`amountCents === 0`)** | `secondaryLabel` fica omitido (`undefined`); o seletor mantém exatamente os rótulos neutros atuais (`À vista (1x)`, `2x`, `3x`, `4x`, …), sem exibir `R$ 0,00` ruidoso e sem invocar `splitInstallmentsCents`. |
| **Valor menor que o nº de parcelas (`0 < amountCents < N`)** | Ex.: `R$ 0,05` (`5` centavos) com opções `6x`, `8x`, `10x`, `12x`, `18x`, `24x`. A guarda `amountCents >= count` evita a exceção `VALIDATION_ERROR` de `splitInstallmentsCents(5, 12)`, omitindo `secondaryLabel` apenas nas opções indivisíveis em centavos (enquanto `1x`–`5x` exibem seus valores normalmente na coluna direita). |
| **Divisão exata (`remainder === 0`)** | Ex.: `R$ 100,00` → `À vista (1x)` \| `R$ 100,00`, `2x` \| `R$ 50,00`, `4x` \| `R$ 25,00`, `5x` \| `R$ 20,00`, `10x` \| `R$ 10,00`. |
| **Divisão não exata (`remainder > 0`, `BR-008`)** | Ex.: `R$ 100,00` em `3x` → `splitInstallmentsCents(10_000, 3) = [3334, 3333, 3333]`. A linha do dropdown permanece visualmente limpa em 2 colunas (`3x` \| `R$ 33,33`) e, ao selecionar `3x`, o banner `role="status"` (`installmentPreview`) imediatamente abaixo informa com transparência total: **`1ª parcela: R$ 33,34 · demais 2x de R$ 33,33`**. |
| **Largura em iPhone `390px` e zero `ellipsis` (`DS-TOK-006`)** | Em `390px` (`358px` internos no `SheetContent`), as 2 colunas (`À vista (1x)` + `R$ 12.345,67` ou `12x` + `R$ 1.028,80`) ocupam com folga os `~303px` disponíveis em 1 única linha sem truncamento. O slot fixo (`w-4 shrink-0`) do `CheckIcon` garante alinhamento vertical exato da coluna de valores em todas as linhas. Para valores extremos, `flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5` permite quebra limpa sem jamais aplicar `text-overflow: ellipsis`, e `Content` aplica `max-w-[calc(100vw-2rem)]`. |
| **Largura no Desktop (`≥ 1024px`)** | No fluxo de cartão (`isCardFlow === true`), o campo `Status` está oculto; usar largura total (`grid-cols-1`) amplia o seletor de `~204px` para `420px`. Em despesa pendente em conta (`!isCardFlow && status === 'pending'`), onde divide linha com `Status`, o layout em 2 colunas (`3x` \| `R$ 33,33`) continua compacto e legível em `~204px` sem truncamento. |
| **Acessibilidade (WCAG 2.1 AA / `DS-A11Y-001`)** | Manter `<label htmlFor={triggerId}>Parcelas</label>`, navegação por teclado (`Space`/`Enter`, `ArrowUp`/`ArrowDown`, `Home`/`End`, `Escape`), alvos de toque `≥ 44px` (`min-h-11`), contraste `≥ 4.5:1` (`text-text-secondary` `#B2B7C4` sobre `#252932` = `7.6:1` AAA / sobre `#1C1F26` > `6.5:1` AA+), e `secondaryLabel` exposto no texto acessível da `option` para leitores de tela (`VoiceOver`/`NVDA`). |
| **Offline / Idempotência (`CTR-OFF-001`, `BR-012`)** | Cálculo 100% síncrono e puro em memória no cliente (`splitInstallmentsCents`), zero chamadas de rede adicionais, funcionamento idêntico offline e zero impacto na submissão/idempotência. |

### Riscos de Regressão Identificados no Código Real

1. **Quebra de seletor exato em teste de componente existente (`tests/components/features/cards-page.test.tsx:683`):**
   - O teste atual digita `R$ 100,00` antes de abrir o seletor e executa `screen.findByRole('option', { name: '3x' })`. Como `secondaryLabel` (`R$ 33,33`) faz parte do texto visível da `option`, o nome acessível passará a ser `'3x R$ 33,33'`, exigindo atualização do seletor no teste (validando inclusive o valor exibido na opção).
2. **Seletor em teste E2E existente (`tests/e2e/cards.spec.ts:232`):**
   - `page.getByRole('option', { name: '3x' })` deve ser refinado para `/^3x\b/i` e ampliado para validar a presença do valor da parcela na opção antes e depois da seleção.
3. **Banner `installmentPreview` (`transaction-sheet.tsx:800-825`):**
   - Os testes `cards-page.test.tsx:686-689` e `cards.spec.ts:235-236` validam `1ª parcela: R$ 33,34 · demais 2x de R$ 33,33`. Deve ser **preservado** intacto.
4. **Risco de crash por `amountCents < N`:**
   - Protegido por guarda explícita `amountCents >= count` e coberto por teste unitário/componente (ex.: `R$ 0,05`).

---

## 4. Proposta de Solução (Aprovada — Exibição Limpa em 2 Colunas)

1. **Evolução retrocompatível do componente base `Select` (`src/web/components/ui/select.tsx` — `AGT-UI-001`):**
   - Estender `SelectOption` com `secondaryLabel?: string`.
   - Estender `SelectProps` com `tabularNums?: boolean` (padrão `false`).
   - **No `SelectPrimitive.Trigger`:**
     - Aplicar `h-auto min-h-11 py-2 text-left` e, quando `tabularNums` for `true`, `tabular-nums`.
     - Envolver o conteúdo em um container `flex-1 min-w-0 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5` contendo `<SelectPrimitive.Value placeholder={placeholder} />` à esquerda e, quando a opção selecionada possuir `secondaryLabel`, `<span className="money-value text-sm font-semibold text-text-secondary">{selectedOption.secondaryLabel}</span>` à direita (logo antes do `<ChevronDownIcon className="text-text-secondary shrink-0" />`).
   - **No `SelectPrimitive.Content`:**
     - Adicionar `max-w-[calc(100vw-2rem)]` junto a `min-w-[var(--radix-select-trigger-width)]`.
   - **No `SelectPrimitive.Item`:**
     - Aplicar `min-h-11` (alvo de toque `≥ 44px`, `DS-TOK-007`) e `tabular-nums` quando `tabularNums` for `true`.
     - Renderizar um bloco `flex-1 min-w-0 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5` com `<SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>` à esquerda e, quando presente, `<span className="money-value text-sm font-semibold text-text-secondary">{option.secondaryLabel}</span>` à direita.
     - Reservar slot fixo à direita para o indicador (`<span className="w-4 shrink-0 flex justify-end"><SelectPrimitive.ItemIndicator><CheckIcon size={15} className="text-accent-interactive" /></SelectPrimitive.ItemIndicator></span>`), mantendo todas as quantias da coluna direita perfeitamente alinhadas na mesma vertical.
2. **Geração dinâmica das opções em `src/web/features/transactions/transaction-sheet.tsx` (`AGT-FE-001`):**
   - Derivar `installmentOptions` via `useMemo` a partir dos números canônicos `[1, 2, 3, 4, 5, 6, 8, 10, 12, 18, 24]` e de `amountCents`:
     - `label`: `count === 1 ? 'À vista (1x)' : `${count}x``;
     - `secondaryLabel`:
       - Se `amountCents <= 0` ou `amountCents < count`: `undefined`;
       - Se `count === 1`: `formatCentsToBRL(amountCents)`;
       - Se `count > 1`: `const parts = splitInstallmentsCents(amountCents, count); formatCentsToBRL(parts[1] ?? parts[0]!)`.
   - Passar `options={installmentOptions}` e `tabularNums` ao `<Select label="Parcelas" />`.
   - Na grade de `Status` + `Parcelas` (`transaction-sheet.tsx:769`), usar `grid-cols-1` quando `isCardFlow` for verdadeiro (largura total no Desktop e Mobile) e manter `grid-cols-1 sm:grid-cols-2` apenas quando `Status` também estiver visível (`!isCardFlow`).
   - Preservar o banner `role="status"` (`installmentPreview`) abaixo do seletor para detalhar a 1ª parcela quando `hasRemainder` for verdadeiro (`BR-008`).

---

## 5. Critérios Objetivos de Aceitação

- [x] **Estado zerado (`R$ 0,00`):** ao abrir `TransactionSheet` em modo despesa no cartão com `amountCents === 0`, o seletor `Parcelas` exibe apenas a coluna de rótulos (`À vista (1x)`, `2x`, `3x`, `4x`, …, `24x`), sem coluna de valor `R$ 0,00`.
- [x] **Exibição em 2 colunas com valor preenchido (`BR-008`):** com valor `R$ 100,00` (`10_000` centavos), o seletor `Parcelas` exibe em 2 colunas alinhadas `À vista (1x)` \| `R$ 100,00`, `2x` \| `R$ 50,00`, `3x` \| `R$ 33,33`, `4x` \| `R$ 25,00`, `5x` \| `R$ 20,00`, `10x` \| `R$ 10,00`, etc., sem poluir as linhas com `(1ª R$ X,XX)`, e exibe o mesmo par em 2 colunas no Trigger fechado.
- [x] **Transparência da 1ª parcela (`BR-008`):** ao selecionar `3x` para `R$ 100,00`, o banner `role="status"` (`installmentPreview`) abaixo do seletor exibe `1ª parcela: R$ 33,34 · demais 2x de R$ 33,33`.
- [x] **Caso de borda `0 < amountCents < N`:** com valor `R$ 0,05` (`5` centavos), não ocorre erro de renderização; opções `1x` a `5x` exibem seus valores na coluna direita e opções `6x` a `24x` omitem a coluna direita mantendo o rótulo neutro.
- [x] **Conformidade `DS-TOK-006` e responsividade (`390×844` e `1920×1080`):** `Trigger` e `Item` usam `tabular-nums` / `.money-value` sem `text-overflow: ellipsis`, mantêm alinhamento vertical consistente da coluna de valores (slot fixo do `CheckIcon`), alvos de toque `≥ 44px`, largura total no fluxo de cartão no Desktop e `0px` de overflow horizontal (`scrollWidth <= clientWidth`) em `390×844` mesmo com valores altos (ex.: `R$ 12.345,67`).
- [x] **Testes de regressão e acessibilidade:**
  - Testes em `tests/components/ui/overlays-and-controls.test.tsx` (cobrindo `secondaryLabel` + `tabularNums` no `Select`) e `tests/components/features/cards-page.test.tsx` (cobrindo `R$ 0,00`, `R$ 100,00` exato e com resto, e `R$ 0,05`).
  - Teste E2E Playwright em `tests/e2e/cards.spec.ts` validando o seletor aberto e fechado em `390×844` e `1920×1080` com auditoria `axe-core` WCAG 2.1 AA sem violações.
  - 4 portões do CI (`GOV-CI-001`: `typecheck`, `lint`, `test` + `validate-docs --strict-approved` e `e2e`) verdes.

---

## 6. Verificação e Fechamento

- **Branch de entrega:** `fix/cr-013-installment-selector-amount-preview` (a partir de `main`)
- **Parecer do Auditor Independente (`AGT-QA-001`):** **Aprovado** (0 defeitos pendentes; defeito `DEF-CR013-001` de `label-content-name-mismatch` identificado na 1ª rodada e corrigido no Ciclo 1 pelo `AGT-UI-001`).
- **Commits auditados da entrega:**
  - `9e6f3f8` — `docs(cr): registrar solicitação aprovada CR-013 para exibição do valor da parcela no seletor`
  - `fd4f037` — `feat(ui): adiciona suporte a secondaryLabel e tabularNums no Select (CR-013)` (`AGT-UI-001`)
  - `f057976` — `feat(cartoes): exibir valor da parcela em 2 colunas no seletor de parcelamento (CR-013)` (`AGT-FE-001`)
  - `c6351f1` — `test(e2e): auditar seletor de parcelas em 2 colunas no TransactionSheet (CR-013)` (`AGT-QA-001`)
  - `221ebce` — `fix(ui): adiciona separador lexical entre label e secondaryLabel no Select (DEF-CR013-001)` (`AGT-UI-001`)
  - `1f4d7cf` — `test(e2e): comparar largura do seletor Parcelas com o container do formulário no Desktop (CR-013)` (`AGT-QA-001`)
- **Evidências dos 4 portões do CI (`GOV-CI-001`):**
  1. `python3 scripts/validate-docs.py --strict-approved` — **PASS** (29 documentos canônicos e 57 arquivos Markdown validados).
  2. `npm run typecheck` e `npm run lint` — **PASS** (0 erros, 0 warnings).
  3. `npm run test:unit` (19 arquivos, 89/89), `npm run test:components` (24 arquivos, 127/127) e `npm run test:integration` contra PostgreSQL 16 real (11 arquivos, 49/49) — **PASS**.
  4. `npm run build` (worker + client) e `npm run test:e2e` em `iphone-390` (`390×844`) e `desktop-1920` (`1920×1080`) (151 passed, 0 failed, 1 skipped pré-existente; 14/14 em `tests/e2e/cards.spec.ts`; 0 violações `axe-core` WCAG 2.1 AA com seletor aberto e fechado) — **PASS**.
