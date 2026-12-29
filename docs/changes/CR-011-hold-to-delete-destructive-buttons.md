---
doc_id: CR-011
title: Confirmação por clique/toque longo (hold-to-delete) com barra de progresso interna em botões destrutivos de exclusão
status: verified
normative: false
owner_scope: change-management
change_level: 2
depends_on:
  - GOV-006
  - DS-001
  - DS-002
  - UX-002
  - PRD-002
  - PRD-004
last_updated: 2026-12-29
---

# Solicitação de Mudança `CR-011` — Confirmação por Clique/Toque Longo (*Hold-to-Delete*) com Barra de Progresso Interna em Botões Destrutivos

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** Toda a aplicação web e PWA — Mobile iOS Safari PWA (`390×844`) e Desktop (`1920×1080`), abrangendo o Design System (`src/web/components/ui/**`, `src/web/styles/tokens.css`) e todas as telas com fluxo destrutivo de exclusão (`src/web/features/**`).
- **Sintoma / Lacuna de UX observada:** Atualmente, todos os botões destrutivos de exclusão (`variant="destructive"`) disparam a mutação `DELETE` imediatamente com um único clique ou toque simples (`onClick`). Mesmo quando precedidos por um diálogo ou bloco de confirmação, o padrão de clique instantâneo no botão vermelho ainda permite confirmação por reflexo/memória muscular ou toque acidental no polegar em telas móveis (`390px`), sem fricção tátil proporcional à irreversibilidade da ação.
- **Comportamento esperado (`Nível 2` — Evolução `1.1+`):**
  - Todo botão destrutivo de **exclusão** no aplicativo deve exigir **clique ou toque longo (*hold-to-confirm*)**;
  - Enquanto o usuário mantém o ponteiro (mouse/toque) ou a tecla (`Enter`/`Space`) pressionados, uma **barra de progresso de exclusão** é preenchida continuamente da esquerda para a direita **dentro do próprio botão**;
  - Caso o usuário solte antes de completar `100%` (ou mova o dedo para fora / pressione `Escape` / perca o foco), a barra é reiniciada e a ação é **cancelada sem nenhum efeito colateral**;
  - Ao completar `100%`, a mutação destrutiva é disparada uma única vez, com transição imediata para o estado `submitting` e trava contra duplo disparo (`BR-012`).

---

## 2. Diagnóstico no Código Real e Inventário Completo de Exclusões

### 2.1 Infraestrutura Atual de Botão e Tokens

1. **`src/web/components/ui/button.tsx` (linhas 12, 38–39, 72–90, 93–120):**
   - A variante `destructive` usa apenas `bg-semantic-danger-soft border border-semantic-danger-border text-semantic-danger font-bold rounded-control hover:brightness-110`.
   - O disparo ocorre exclusivamente em `handleClick` (`onClick` síncrono/assíncrono), sem suporte a eventos de pressão contínua (`onPointerDown`/`onPointerUp`/`onPointerCancel`/`onPointerLeave`, `onKeyDown`/`onKeyUp`), temporizador de progresso, camada interna de barra ou proteção contra menu de contexto iOS (`-webkit-touch-callout`).
2. **`src/web/styles/tokens.css` (linhas 44–46 e 265–278):**
   - Os tokens de perigo atuais são apenas `--color-semantic-danger: #FB7185`, `--color-semantic-danger-soft: rgba(251, 113, 133, 0.14)` e `--color-semantic-danger-border: rgba(251, 113, 133, 0.35)`. Não existe ainda um token de preenchimento sólido de alto contraste para a barra interna de progresso destrutiva.
   - **Achado crítico (`tokens.css:265-278`):** A regra global `@media (prefers-reduced-motion: reduce)` força `transition-duration: 0.01ms !important` e `animation-duration: 0.01ms !important` em `*`, `*::before` e `*::after`. Logo, **é proibido** depender de `animationend`/`transitionend` CSS para cronometrar o *hold*, pois isso faria o botão disparar em `0.01ms` para usuários com movimento reduzido.

### 2.2 Inventário Completo dos Botões e Fluxos de Exclusão (Mutações `DELETE` em `src/web/lib/api-client.ts`)

Foram inspecionados todos os 12 endpoints `method: 'DELETE'` de `src/web/lib/api-client.ts` e todas as ocorrências de `variant="destructive"`, `TrashIcon` e fluxos de remoção em `src/web/features/**`:

#### A. Fluxos Destrutivos de Exclusão no Escopo do `CR-011` (10 fluxos / 11 botões finais de execução)

| # | Domínio / Tela | Arquivo e Linhas | Padrão Atual de Fluxo | Gatilho Inicial (1º passo) | Botão Final que Dispara `DELETE` (2º passo) | Endpoint `DELETE` (`api-client.ts`) |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- |
| 1a | **Extrato** — Lançamento simples / Transferência | `src/web/features/transactions/transaction-sheet.tsx:897-908, 941-999` | Diálogo secundário (`<Dialog>` "Confirmar exclusão") | `Excluir` (`variant="destructive"`, L898-907) | **`Excluir`** (`variant="destructive"`, L989-997) | `DELETE /api/v1/transactions/:id?scope=single` (L922) |
| 1b | **Extrato** — Lançamento parcelado (escolha de escopo) | `src/web/features/transactions/transaction-sheet.tsx:897-908, 941-977` | Diálogo secundário com 3 escolhas (`DS-COMP-007`) | `Excluir` (`variant="destructive"`, L898-907) | **`Excluir só esta parcela`** (L953-960) **e** **`Excluir todas as parcelas`** (L961-968) | `DELETE /api/v1/transactions/:id?scope=single\|all_installments` (L922) |
| 2 | **Carteira** — Conta / Caixinha | `src/web/features/wallet/wallet-sheets.tsx:202-239` | Diálogo secundário (`<Dialog>` "Remover conta" — arquiva se houver histórico) | `Excluir ou arquivar` (`variant="destructive"`, L202-208) | **`Confirmar`** (`variant="destructive"`, L228-236) | `DELETE /api/v1/accounts/:id` (L739) |
| 3 | **Cartões** — Cartão de Crédito | `src/web/features/cards/card-sheets.tsx:319-353, 438-448` | Etapa inline na mesma folha (`confirmingDelete` — arquiva se houver histórico) | `Excluir` (`variant="destructive"`, L439-447) | **`Confirmar remoção`** (`variant="destructive"`, L339-351) | `DELETE /api/v1/cards/:id` (L1013) |
| 4 | **Planejar** — Recorrência | `src/web/features/planning/recurrence-sheet.tsx:627-637, 665-694` | Diálogo secundário (`<Dialog>` "Excluir recorrência?" — preserva pagos) | `Excluir` (`variant="destructive"`, L627-636) | **`Confirmar exclusão`** (`variant="destructive"`, L680-691) | `DELETE /api/v1/recurrences/:id` (L594) |
| 5 | **Planejar** — Categoria | `src/web/features/planning/category-sheet.tsx:310-320, 347-376` | Diálogo secundário (`<Dialog>` "Excluir categoria?" — arquiva se houver histórico) | `Excluir` (`variant="destructive"`, L310-319) | **`Confirmar exclusão`** (`variant="destructive"`, L362-373) | `DELETE /api/v1/categories/:id` (L468) |
| 6 | **Planejar** — Teto de Despesa / Meta de Aporte | `src/web/features/planning/budget-sheet.tsx:410-425, 451-484` | Diálogo secundário (`<Dialog>` "Excluir teto/meta?") | `Excluir teto` / `Excluir meta` (`variant="destructive"`, L412-423) | **`Confirmar exclusão`** (`variant="destructive"`, L470-481) | `DELETE /api/v1/budgets/:id` (L547) |
| 7 | **Comercial** — Venda (à vista ou fiado) | `src/web/features/commercial/sale-sheet.tsx:1081-1124` | Bloco inline na mesma folha (`confirmDeleteSale` — estorna entradas) | `Excluir venda` (`variant="ghost"`, L1113-1121) | **`Confirmar exclusão`** (`variant="destructive"`, L1099-1109) | `DELETE /api/v1/commercial/sales/:id` (L1349) |
| 8 | **Comercial** — Estorno de Amortização de Fiado | `src/web/features/commercial/sale-sheet.tsx:627-668` | Bloco inline no item de amortização (`confirmReverseAmortId`) | `Estornar` (`variant="ghost"`, L628-637) | **`Confirmar estorno`** (`variant="destructive"`, L653-665) | `DELETE /api/v1/commercial/sales/:id/amortizations/:amortizationId` (L1385) |
| 9 | **Comercial** — Cliente | `src/web/features/commercial/client-sheets.tsx:256-295` | Bloco inline na mesma folha (`confirmArchive` — arquiva se houver vendas) | `Arquivar / excluir cliente` (`variant="ghost"`, L286-294) | **`Confirmar`** (`variant="destructive"`, L272-282) | `DELETE /api/v1/commercial/clients/:id` (L1257) |
| 10 | **Comercial** — Item de Catálogo | `src/web/features/commercial/catalog-item-sheet.tsx:242-281` | Bloco inline na mesma folha (`confirmArchive` — inativa se houver vendas) | `Inativar / excluir item` (`variant="ghost"`, L272-280) | **`Confirmar inativação`** (`variant="destructive"`, L258-268) | `DELETE /api/v1/commercial/catalog/:id` (L1169) |

#### B. Ações Destrutivas/Remoção Explicitamente **Fora** do Escopo de *Hold-to-Delete* (Sem Perda de Dados)

Para evitar ambiguidade durante a implementação e revisão de QA, as 5 ações abaixo foram auditadas e **não** devem exigir *hold-to-delete*:

1. **`Sair da conta`** (`src/web/features/settings/settings-page.tsx:366-374`, `variant="destructive"`, `POST /logout`): encerra sessão no dispositivo, reversível com novo login Google OAuth.
2. **`Desativar Push`** (`src/web/features/notifications/push-settings-card.tsx:181-192`, `variant="secondary"`, `DELETE /api/v1/push/subscriptions` em `api-client.ts:1529`): alternância reversível de preferência de notificação.
3. **`Desreservar` / `Remover reserva`** (`src/web/features/transactions/reservation-sheet.tsx:273-307`, `variant="primary"`, `DELETE /api/v1/reservations/:id` em `api-client.ts:833`): libera valor reservado de volta ao saldo livre da *Caixinha de Contas* (reversível sem perda de lançamento).
4. **`Remover` regra de distribuição** (`src/web/features/planning/allocation-rules-sheet.tsx:299-308`, `variant="row-action"`): edição local de rascunho antes de `Salvar`.
5. **`Remover` linha de item da venda** (`src/web/features/commercial/sale-sheet.tsx:837-845`, `variant="ghost"`): edição local de rascunho antes de `Salvar venda`.

---

## 3. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 2 (Evolução `1.1+`)** — introduz novo contrato de interação no Design System (`DS-001`, `DS-002`) e altera o comportamento de confirmação em telas existentes (`UX-002`). **Exige atualização prévia das especificações normativas antes da implementação em código.**
- **Papéis da Onda 3 envolvidos:**
  1. Atualização documental prévia (`DS-001`, `DS-002`, `UX-002`) + validação `doc-guardian` (`AGT-GOV-001`);
  2. `AGT-UI-001` (*Design System Engineer*): novo token `--color-semantic-danger-fill` em `src/web/styles/tokens.css`, novo componente `HoldToDeleteButton` em `src/web/components/ui/hold-to-delete-button.tsx` (exportado em `src/web/components/ui/index.ts`) e testes de componente + `axe-core`;
  3. `AGT-FE-001` (*Frontend PWA Engineer*): adoção de `HoldToDeleteButton` nos 10 fluxos listados na Seção 2.2-A e atualização dos testes de features afetados;
  4. `AGT-QA-001` (*QA & UI Auditor*): atualização dos testes E2E afetados, novos cenários E2E (soltar antes cancela sem mutação, segurar até 100% executa `DELETE` uma única vez, operação por teclado `Space`/`Enter`, `390×844` iOS PWA e `1920×1080` Desktop + `axe-core`).

### 3.1 Seções Exatas de Especificações a Atualizar Antes da Implementação

1. **`docs/design/01-visual-identity-and-tokens.md` (`DS-001`):**
   - **`DS-PRIN-001` (Seção 1, item 6 — Prevenção de erros, linha 32):** acrescentar que exclusões destrutivas exigem confirmação por clique/toque longo (*hold-to-delete*) com barra de progresso interna, além de cancelamento seguro via `Escape` e trava `BR-012`.
   - **`DS-TOK-004` (Seção 2.3 — Acento Interativo e Semântica Financeira, linha 76):** registrar o sub-token canônico `semantic.danger-fill` (`#BE123C`) para preenchimento de barra de progresso interna em botões destrutivos *hold-to-delete*, garantindo contraste `≥ 6.0:1` com texto `text.primary` (`#FAFAFC`) / `text.on-accent` (`#FFFFFF`).
2. **`docs/design/04-component-catalog-and-states.md` (`DS-002`):**
   - **`DS-COMP-001` (Seção 1, linhas 30–46 — Botões e Controles de Ação):**
     - Na linha **Destrutivo** da tabela (linha 36): especificar o padrão *Hold-to-Delete* obrigatório para ações destrutivas de exclusão/estorno/arquivamento irreversível, com barra de progresso preenchida da esquerda para a direita dentro do botão (`semantic.danger-fill` sobre `semantic.danger-soft`) e duração padrão de `1000 ms`;
     - Na lista de **Estados obrigatórios** (linhas 39–45): adicionar o estado `holding` (entre `active` e `submitting`), detalhando resposta imediata `≤ 50 ms`, avanço contínuo da barra interna de `0%` a `100%`, cancelamento sem efeito colateral ao soltar `< 100%` e disparo único com transição imediata para `submitting` ao atingir `100%`.
   - **`DS-COMP-007` (Seção 1, linhas 84–88 — Diálogos, Folhas, *Popovers* e Exclusões Seguras):**
     - Na cláusula **Semântica e Cancelamento Seguro** (linha 87): explicitar que, nos diálogos e blocos de confirmação de exclusão (simples ou com escolha de escopo como `Excluir só esta parcela` / `Excluir todas as parcelas`), o botão final que dispara a exclusão adota o contrato *hold-to-delete* de `DS-COMP-001`, mantendo `Escape` e clique no *backdrop* como cancelamento imediato sem efeitos colaterais (inclusive interrompendo um *hold* em andamento).
   - **`DS-A11Y-001` (Seção 2, linhas 97–104 — Contrato de Acessibilidade e Teclado):**
     - Item 1 (Contraste): explicitar garantia de contraste `≥ 4.5:1` do rótulo sobre a barra durante todo o preenchimento (`0%` a `100%`);
     - Item 3 (Teclado): explicitar acionamento do *hold-to-delete* mantendo `Enter` ou `Space` pressionados (ignorando `repeat`), com cancelamento ao soltar antes de `100%`, ao pressionar `Escape` ou ao perder o foco (`blur`);
     - Item 4 (Movimento Reduzido): explicitar que sob `prefers-reduced-motion: reduce` o temporizador de confirmação **não** é encurtado para `0.01ms`; o tempo de *hold* é preservado via controle em JavaScript com feedback visual de progresso sem animação agressiva.
3. **`docs/design/03-screens-and-interaction-specs.md` (`UX-002`):**
   - **`UX-SCR-002` (linha 58):** adicionar menção concisa de que os botões finais de exclusão (simples e parcelados) utilizam confirmação por toque/clique longo (`DS-COMP-001`).
   - **`UX-SCR-004` (linha 72) e `UX-SCR-005` (linha 78):** referência curta ao padrão *hold-to-delete* (`DS-COMP-001`) nas exclusões de recorrências, categorias/orçamentos, vendas, estornos, clientes e catálogo.

### 3.2 Impacto Técnico Crítico: iOS Safari PWA, WCAG 2.1 AA, `BR-012` e Testes

1. **iOS Safari PWA (`390×844`, WebKit standalone):**
   - **Callout e seleção nativa:** Toque longo em WebKit dispara seleção de texto ou menu de contexto. O componente deve aplicar `select-none`, `[-webkit-user-select:none]`, `[-webkit-touch-callout:none]`, `touch-none` (ou `touch-manipulation` com cancelamento em deslocamento `> 12px`) e `onContextMenu={(e) => e.preventDefault()}`.
   - **Cancelamento confiável de gesto:** Usar Pointer Events (`onPointerDown` apenas para botão primário `event.button === 0`, `onPointerUp`, `onPointerCancel`, `onPointerLeave`, `onLostPointerCapture`). Se o iOS interromper o toque (ex.: gesto de borda, notificação ou rolagem do *bottom sheet*), `pointercancel` deve cancelar o *hold* imediatamente e zerar a barra sem disparar a mutação.
   - **Feedback tátil imediato (`NFR-PERF-002`):** Ao receber `pointerdown`, iniciar visualmente a barra e o estado `holding` no mesmo frame (`≤ 50 ms`).
   - **Área mínima de toque (`DS-TOK-007`):** Preservar `min-h-11` (`44px`) em todos os botões *hold-to-delete* (inclusive os que hoje usam `size="sm"` em `sale-sheet.tsx:656,1102`, `catalog-item-sheet.tsx:261`, `client-sheets.tsx:275`, garantindo `min-h-11` em mobile).
2. **Acessibilidade WCAG 2.1 AA (`DS-A11Y-001`):**
   - **Contraste durante o progresso (cálculo verificado):**
     - Fundo inativo: `semantic.danger-soft` (`rgba(251, 113, 133, 0.14)`) composto sobre `surface.card` (`#14161B`) resulta em `#34232A` (`L ≈ 0.0218`).
     - Preenchimento da barra: **não usar** `#FB7185` sólido (contraste de `#FFFFFF` sobre `#FB7185` é `2.69:1`, **reprovado** em AA). Usar novo token `semantic.danger-fill` (`#BE123C`, `L ≈ 0.117`) com borda frontal nítida de `2px` em `semantic.danger` (`#FB7185`).
     - Texto/ícone do botão em estado `holding`: usar `text.primary` (`#FAFAFC`, `L ≈ 0.961`) sobre ambas as áreas — contraste de **`14.08:1` (AAA)** na porção não preenchida (`#34232A`) e **`6.05:1` (AA+)** na porção preenchida (`#BE123C`), eliminando qualquer queda de legibilidade enquanto a barra cruza o texto.
     - No estado `idle`, `semantic.danger` (`#FB7185`) sobre `#34232A` já mantém `5.43:1` (AA).
   - **Operação por teclado:** Suportar `Enter` e `Space` mantidos pressionados (`onKeyDown` prevenindo scroll de `Space` e ignorando `event.repeat === true`), cancelando em `onKeyUp` antes de `100%`, em `Escape` ou em `onBlur`.
   - **Leitores de tela:** Incluir instrução acessível (ex.: `<span className="sr-only">Mantenha pressionado para confirmar</span>` vinculada via `aria-describedby` ou `aria-description`) e manter o nome acessível claro do botão (`Excluir`, `Confirmar exclusão`, `Excluir só esta parcela`, etc.). Evitar que a barra interna (`aria-hidden="true"`) seja lida como elemento redundante.
   - **`prefers-reduced-motion: reduce`:** Como `tokens.css:265-278` reduz durações CSS para `0.01ms !important`, o avanço e o disparo **devem** ser governados em JavaScript (`performance.now()` + `requestAnimationFrame` para progresso visual e `setTimeout` para conclusão exata em `holdDurationMs`). O elemento da barra usa `style={{ transform: \`scaleX(${progress})\` }}` com `transform-origin: left center` (sem depender de `transition-duration`), garantindo que o tempo de segurança de `1000 ms` funcione igualmente com movimento reduzido ativo.
3. **Trava contra Duplo Disparo (`BR-012`):**
   - Ao atingir `100%`, o componente marca `inFlightRef.current = true` sincronamente, cancela timers/rAF, ativa `internalSubmitting` (`disabled` + `aria-busy="true"` + `SpinnerIcon`) e invoca `onConfirm()` uma única vez.
   - O evento `click` nativo que o navegador eventualmente dispara no `pointerup`/`keyup` após completar `100%` deve ser ignorado/suprimido (`onClick={(e) => e.preventDefault()}`), impedindo qualquer disparo duplicado ou acidental por clique simples.
   - Limpeza obrigatória de `requestAnimationFrame` e `setTimeout` no `useEffect` de desmontagem (ex.: se o diálogo fechar durante o *hold*).
4. **Riscos de Regressão em Testes Existentes:**
   - **Testes E2E que hoje fazem `.click()` em botões finais destrutivos (precisarão de helper `holdButton(locator, durationMs)`):**
     - `tests/e2e/planning.spec.ts:213` (`confirmDialog.getByRole('button', { name: 'Confirmar exclusão' }).click()`);
     - `tests/e2e/commercial.spec.ts:287-288` (`confirmDialog.getByRole('button', { name: 'Confirmar inativação' }).click()`);
     - `tests/e2e/commercial.spec.ts:510-512` (`reverseDialog.getByRole('button', { name: 'Confirmar estorno' }).click()`).
   - **Testes de componente que hoje fazem `user.click()` em botões finais destrutivos:**
     - `tests/components/features/commercial-page.test.tsx:722-724` (`Confirmar estorno`);
     - `tests/components/features/extract-and-transaction-sheet.test.tsx:440-450` (valida abertura do diálogo de parcelamento e cancelamento via `Escape` — permanece compatível e deve ganhar cobertura do *hold* incompleto vs. completo);
     - `tests/components/ui/button.test.tsx:21` e `tests/components/ui/overlays-and-controls.test.tsx:54-55` (testam `Button variant="destructive"` genérico — permanecem verdes).

---

## 4. Proposta de Solução

### 4.1 Duração Recomendada do *Hold*

- **Padrão canônico: `1000 ms` (`1,0 s`).**
  - `< 700 ms` é curto demais para o usuário perceber a barra e interromper um toque reflexivo em mobile;
  - `≥ 1500 ms` gera percepção de lentidão em ações recorrentes (como limpar lançamentos ou estornar amortizações);
  - `1000 ms` oferece equilíbrio direto entre prevenção de erro e responsividade ágil, com prop configurável `holdDurationMs = 1000` (permitindo testes unitários com fake timers sem acoplamento rígido).

### 4.2 Arquitetura do Componente (`AGT-UI-001`)

- Criar **`HoldToDeleteButton`** em `src/web/components/ui/hold-to-delete-button.tsx` e exportá-lo em `src/web/components/ui/index.ts`, em vez de sobrecarregar `Button` com estado de gesto em todos os botões não-destrutivos do app:
  - **Interface tipada segura:** expõe `onConfirm: () => void | Promise<unknown>` (em vez de `onClick`), impedindo que um desenvolvedor conecte um clique simples por engano;
  - **Props:** `holdDurationMs?: number` (default `1000`), `holdingLabel?: string` (opcional — por padrão mantém o rótulo original ou exibe micro-indicação sem deslocar largura), `submitting?: boolean`, `submittingLabel?: string`, `size?: ButtonSize`, `leftIcon?: ReactNode`, `disabled?: boolean`, `className?: string`, `children: ReactNode`;
  - **Anatomia visual interna:**
    - Container `<button type="button">` com `relative overflow-hidden select-none [-webkit-user-select:none] [-webkit-touch-callout:none] touch-none` e base visual destrutiva (`bg-semantic-danger-soft border border-semantic-danger-border rounded-control font-bold`);
    - Camada de progresso (`<span aria-hidden="true">`) posicionada em `absolute inset-0 origin-left bg-semantic-danger-fill border-r-2 border-semantic-danger pointer-events-none`, escalada de `0` a `1` via `style={{ transform: \`scaleX(${progress})\` }}` (visível apenas quando `progress > 0`);
    - Camada de conteúdo (`<span className="relative z-10 inline-flex items-center justify-center gap-2">`) que alterna a cor do texto de `text-semantic-danger` (`idle`) para `text-text-primary` (`holding` e `submitting`), garantindo contraste `≥ 6.05:1` em 100% da barra;
    - Atributos de estado observáveis para QA e testes: `data-state="idle" | "holding" | "submitting" | "disabled"` e `data-hold-progress` (`0` a `100`).

### 4.3 Comportamento com os Diálogos / Blocos de Confirmação Existentes

Foram avaliadas duas opções de fluxo para os 10 casos da Seção 2.2-A:

| Critério | **Opção A (Recomendada): Preservar diálogos/avisos existentes + *Hold-to-Delete* no botão final de execução** | **Opção B (Alternativa): Remover o 2º diálogo em exclusões simples e aplicar *Hold-to-Delete* direto no 1º botão `Excluir`** |
| :--- | :--- | :--- |
| **Clareza de consequência (`DS-PRIN-001`)** | Preserva 100% dos avisos de domínio (arquivamento automático se houver histórico, preservação de pagos em recorrências, estorno de entradas em vendas) e a escolha de escopo em parcelados (`Excluir só esta parcela` vs. `Excluir todas as parcelas`). | Perde os textos explicativos de consequência financeira em contas, cartões, recorrências, categorias, vendas, clientes e catálogo (precisaria embutir avisos permanentes nas folhas de edição). |
| **Segurança no Mobile `390px`** | Zero risco de iniciar *hold* acidental ao apoiar o polegar no rodapé do *bottom sheet* de edição. | Maior risco de acionamento acidental ao rolar ou segurar o rodapé de formulários longos (`transaction-sheet`, `recurrence-sheet`, `sale-sheet`). |
| **Consistência entre fluxos** | Uniforme nos 10 fluxos (todos os botões finais que disparam `DELETE` usam `HoldToDeleteButton`). | Fluxos híbridos (parcelados continuam com diálogo; demais ficam diretos). |
| **Fricção** | 1 toque para abrir aviso/escopo + `1,0 s` de *hold* para executar. | `1,0 s` de *hold* direto (1 toque a menos em exclusões simples). |

- **Decisão aprovada (2026-12-29):** Adotada a **Opção A** com duração padrão de **`1000 ms` (`1,0 s`)** validada em protótipo interativo — manter o diálogo/bloco de aviso e escolha de escopo existentes (preservando `DS-COMP-007` e `AUD-UX-018`) e substituir **todos os 11 botões finais que disparam `DELETE`** (Seção 2.2-A) por `HoldToDeleteButton`.
- **Uniformidade opcional de rótulo:** manter nomes acessíveis claros e objetivos (ex.: `Segurar para excluir` ou manter `Excluir` / `Confirmar exclusão` / `Excluir só esta parcela` / `Excluir todas as parcelas` com indicação visual sutil de segurar ou troca para `Segurando…` durante o *hold*). Recomenda-se **preservar os rótulos de ação explícitos** (`Excluir`, `Excluir só esta parcela`, `Excluir todas as parcelas`, `Confirmar exclusão`, `Confirmar remoção`, `Confirmar estorno`, `Confirmar inativação`, `Confirmar`) e adicionar dica curta no aviso ou subtítulo do diálogo (ex.: *"Segure o botão para confirmar"*), preservando clareza sem estourar largura em `390px`.

---

## 5. Critérios Objetivos de Aceitação

- [x] **Especificações normativas atualizadas e aprovadas antes do código:** `DS-001` (`DS-PRIN-001`, `DS-TOK-004`), `DS-002` (`DS-COMP-001`, `DS-COMP-007`, `DS-A11Y-001`) e `UX-002` (`UX-SCR-002`, `UX-SCR-004`, `UX-SCR-005`) atualizados, `python3 scripts/validate-docs.py --strict-approved` verde e revisão `doc-guardian` concluída.
- [x] **Componente base `HoldToDeleteButton` entregue (`AGT-UI-001`):**
  - Token `--color-semantic-danger-fill: #BE123C` definido exclusivamente em `src/web/styles/tokens.css`;
  - Clique/toque simples (`< holdDurationMs`) **nunca** dispara `onConfirm`;
  - Barra de progresso interna preenche suavemente da esquerda para a direita durante `1000 ms` e zera imediatamente ao soltar antes de `100%`, ao sair do botão (`pointerleave`), em `pointercancel`, `Escape` ou `blur`;
  - Ao completar `100%`, dispara `onConfirm` exatamente 1 vez e trava imediatamente (`disabled`, `aria-busy="true"`, `BR-012`), ignorando `click` subsequente;
  - Proteções iOS Safari PWA aplicadas (`-webkit-touch-callout: none`, `select-none`, `touch-none`, `onContextMenu` bloqueado, altura mínima `44px` em mobile);
  - Operável 100% por teclado (`Enter` / `Space` mantidos pressionados, ignorando `event.repeat`) e respeitando `prefers-reduced-motion: reduce` sem encurtar o tempo de *hold* para `0.01ms`;
  - Contraste `≥ 4.5:1` verificado tanto em `idle` quanto durante `holding` (texto `text.primary` sobre `semantic.danger-soft` e `semantic.danger-fill`), com zero violações `axe-core`.
- [x] **Cobertura completa nos 10 fluxos de exclusão (`AGT-FE-001`):** Todos os 11 botões finais da Seção 2.2-A (lançamento simples, parcelado `só esta` e `todas`, conta, cartão, recorrência, categoria, teto/meta, venda, estorno de amortização, cliente e item de catálogo) migrados para `HoldToDeleteButton`; ações fora de escopo da Seção 2.2-B preservadas como clique simples.
- [x] **Testes automatizados e QA independente (`AGT-QA-001`):**
  - Testes unitários/componente cobrindo: soltar antes de `100%` (sem disparo), completar `100%` (1 disparo), trava `BR-012` em promessa pendente, teclado (`Space`/`Enter` + `Escape`/`blur`), `pointercancel` e `axe-core`;
  - Testes E2E existentes (`planning.spec.ts`, `commercial.spec.ts`) atualizados + cenário E2E explícito em `390×844` (mobile) e `1920×1080` (desktop) validando que soltar antes cancela sem chamada `DELETE` e segurar até o fim executa `DELETE` com `Idempotency-Key` e zero violações `axe-core`;
  - Todos os 4 portões do CI (`GOV-CI-001`) verdes.

---

## 6. Verificação e Fechamento

- **Branch:** `feat/cr-011-hold-to-delete-destructive-buttons`
- **Data de fechamento:** `2026-12-29`
- **Parecer `doc-guardian` (`AGT-GOV-001`):** **Aprovado** (paridade com `IDX-001`, DRY documental, grafo de impacto e `validate-docs.py --strict-approved` verde).
- **Parecer `AGT-QA-001`:** **Aprovado** (zero defeitos).
- **Commits da entrega:**
  1. `488241c` (`AGT-DES-001`): `docs(design): atualiza DS-001, DS-002 e UX-002 com padrão hold-to-delete (CR-011)`
  2. `8be2282` (`AGT-UI-001`): `feat(ui): adiciona token semantic.danger-fill e componente HoldToDeleteButton (CR-011)`
  3. `26ff309` (`AGT-FE-001`): `feat(frontend): adota HoldToDeleteButton nos 11 botões finais de exclusão (CR-011)`
  4. `7fe66c6` (`AGT-QA-001`): `test(e2e): atualiza exclusões para hold-to-delete e adiciona suíte CR-011 WCAG 2.1 AA`
- **Evidências dos 4 portões do CI (`GOV-CI-001`):**
  - `python3 scripts/validate-docs.py --strict-approved` — PASS (`29 documentos canônicos e 56 arquivos Markdown validados`)
  - `npm run typecheck` — PASS (`0 erros`)
  - `npm run lint` — PASS (`0 erros`, `0 warnings`)
  - `npm run test:unit` — PASS (`19 arquivos / 89 testes`)
  - `npm run test:components` — PASS (`24 arquivos / 124 testes`, incluindo `hold-to-delete-button.test.tsx`, `tokens-contract.test.ts`, `commercial-page.test.tsx`, `extract-and-transaction-sheet.test.tsx` e `axe-core`)
  - `npm run test:integration` (PostgreSQL 16 via Podman) — PASS (`11 arquivos / 49 testes`)
  - `npm run build` — PASS (Worker + Client PWA)
  - `npm run test:e2e` (`iphone-390` `390×844` + `desktop-1920` `1920×1080`) — PASS (`149 passed, 1 skipped, 0 failed`, incluindo `cr011-hold-to-delete-destructive-buttons.spec.ts` com cancelamento `< 100%`, execução única `BR-012` + `Idempotency-Key`, teclado `Space`/`Enter`/`Escape`, `prefers-reduced-motion: reduce` e `axe-core` WCAG 2.1 AA)
