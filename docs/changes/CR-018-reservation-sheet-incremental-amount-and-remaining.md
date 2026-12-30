---
doc_id: CR-018
title: Melhoria de UX no diálogo de Ajustar reserva (exibir quanto falta reservar e modo incremental de adição)
status: verified
normative: false
owner_scope: change-management
change_level: 1
depends_on:
  - GOV-006
  - PRD-002
  - PRD-003
  - DS-001
  - DS-002
last_updated: 2026-12-30
---

# Solicitação de Mudança `CR-018` — Melhoria de UX no diálogo de Ajustar reserva (exibir quanto falta reservar e modo incremental de adição)

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** UI Mobile iOS PWA (`390×844`) e Desktop (`1920×1080`), em todos os pontos que abrem a folha/diálogo `ReservationSheet` (**Carteira**, **Cartões / Faturas**, **Painel / Radar** e **Extrato**).
- **Sintomas observados:**
  1. **Ausência explícita de quanto falta reservar (`R$`):** Ao abrir `ReservationSheet` para uma fatura ou despesa pendente, o cabeçalho exibe `Total R$ X` e o bloco de resumo mostra apenas **Livre na Caixinha** e **Já reservado**. O usuário precisa calcular mentalmente `Total − Já reservado` para saber quanto ainda falta cobrir.
  2. **Fricção cognitiva ao complementar reserva parcial:** Quando o item já possui reserva parcial (ex.: fatura de `R$ 500,00` com `R$ 348,60` já reservados e `R$ 25,00` livres na Caixinha de Contas), o campo `MoneyInput` abre preenchido com `348,60` exigindo o **novo valor total reservado**. Para aplicar os `R$ 25,00` livres, o usuário precisa somar mentalmente (`348,60 + 25,00 = 373,60`), apagar o campo inteiro e digitar `37360` — sem pré-visualização do total resultante e sem atalho para somar o valor livre ou completar o restante.
  3. **Inconsistência secundária descoberta na auditoria (Painel/Radar e Extrato):** Quando uma despesa **já parcialmente ou totalmente reservada** é aberta via **Painel/Radar** ou **Extrato** (`TransactionSheet` → `Ajustar reserva`), o `ReservationSheet` recebe `reservationId: null` e `reservationVersion: null`, abrindo com título errado (`"Reservar na Caixinha de Contas"`), sem botão `"Desreservar"`, e disparando `POST /api/v1/reservations`, que é rejeitado pelo backend (`VALIDATION_ERROR`: *"Ja existe uma reserva desta caixinha para esta despesa. Atualize a reserva existente."*).
- **Comportamento esperado:**
  1. Exibir explicitamente **Falta reservar (`R$`)** em `tabular-nums` e sem truncamento em `390px` (`DS-TOK-006`, `DS-PRIN-001` Clareza).
  2. Para itens parcialmente reservados (`0 < currentReservedCents < amountCents`), permitir informar diretamente **quanto deseja adicionar à reserva** (ex.: digitar `25,00` para somar automaticamente aos `348,60` → `373,60`), com **pré-visualização clara do novo total resultante** antes de confirmar (`DS-PRIN-001` Eficiência e Previsibilidade), preservando integralmente a capacidade de **definir valor total**, **reduzir** ou **desreservar** (`BR-004`, `REQ-006`).
  3. Garantir comportamento idêntico e funcional em todas as 4 superfícies de abertura (`DS-PRIN-001` Consistência, `DS-COMP-007`).

---

## 2. Causa-Raiz Comprovada no Código

### 2.1. Diagnóstico no componente `ReservationSheet`

Inspeção de `src/web/features/transactions/reservation-sheet.tsx`:
- **Linhas `52` e `56-67`:** O componente mantém apenas um estado numérico `valueCents`, sempre interpretado como **valor total desejado** (`reservedAmountCents`). Ao abrir para um item com reserva existente (`target.currentReservedCents > 0`), `valueCents` é inicializado com `target.currentReservedCents`, forçando o usuário a fazer aritmética mental e sobrescrever o total para adicionar um aporte parcial.
- **Linhas `78-80`:** Calcula apenas `pocketFreeCents`, `maxAvailableForThisBill` e `hasExistingReservation = Boolean(target.reservationId && target.reservationVersion)`. Não calcula `remainingToReserveCents = Math.max(0, target.amountCents - target.currentReservedCents)`.
- **Linhas `204-217`:** Renderiza um grid fixo de 2 colunas com apenas `Livre na Caixinha` e `Já reservado` — omitindo `Falta reservar`.
- **Linhas `220-235`:** Renderiza um único `MoneyInput` sem modo incremental (`Adicionar` vs. `Definir total`) e sem pré-visualização do novo total resultante.
- **Linhas `253-283`:** Os atalhos rápidos oferecem apenas frações absolutas (`100%`, `50%`) e `Desreservar` — nenhum atalho contextual para adicionar o saldo livre disponível ou completar exatamente o valor faltante.

### 2.2. Inventário completo de todos os pontos de abertura de `ReservationSheet`

| Superfície | Arquivo e linhas | Disparador na UI | `amountCents` / `currentReservedCents` | `reservationId` / `reservationVersion` | Observação |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Carteira** (`/carteira`) | `src/web/features/wallet/wallet-page.tsx:254-265, 755-756, 988-993` | Clique em item da lista de reservas da Caixinha de Contas (`Ajustar reserva de <item>`) ou atalho `scrollToReservations` (`267-273`) | `item.targetAmountCents` / `item.reservedAmountCents` | Passados corretamente (`item.reservationId`, `item.reservationVersion`) via `walletQuery.data.reservations` | `PATCH` e `DELETE` funcionam normalmente para despesas e faturas. |
| **Cartões / Faturas** (`/cartoes`) | `src/web/features/cards/cards-page.tsx:278-292, 530-539, 742-748` | Botão `Reservar` / `Ajustar reserva` no card da fatura ativa | `invoiceSummary.remainingCents` / `invoiceSummary.reservedCents` | Passados corretamente (`existing?.id ?? null`, `existing?.version ?? null`) via `invoiceDetailQuery.data.reservations` | `POST`, `PATCH` e `DELETE` funcionam normalmente; já passa `onNavigateToBillsPocket`. |
| **Painel / Radar** (`/painel`) | `src/web/features/dashboard/dashboard-page.tsx:361-372, 1186, 1211-1216` (via `src/web/features/transactions/transaction-sheet.tsx:899-908`) | Abrir despesa pendente do Radar → `TransactionSheet` → botão `Reservar` / `Ajustar reserva` | `tx.amountCents` / `tx.reservedAmountCents` | **Bug comprovado:** `null` / `null` hardcoded (`dashboard-page.tsx:367-368`) | Se `tx.reservedAmountCents > 0`, `hasExistingReservation` vira `false` e confirmar chama `POST`, falhando no backend. Também não passa `onNavigateToBillsPocket`. |
| **Extrato** (`/extrato`) | `src/web/features/extract/extract-page.tsx:462-473, 1135, 1160-1165` (via `src/web/features/transactions/transaction-sheet.tsx:899-908`) | Abrir despesa pendente no Extrato → `TransactionSheet` → botão `Reservar` / `Ajustar reserva` | `tx.amountCents` / `tx.reservedAmountCents` | **Bug comprovado:** `null` / `null` hardcoded (`extract-page.tsx:468-469`) | Mesmo bug do Painel/Radar ao tentar ajustar/adicionar/desreservar despesa já reservada. Também não passa `onNavigateToBillsPocket`. |

### 2.3. Comportamento comprovado do Backend (`src/server/modules/wallet/service.ts`)

- **`createReservation` (`lines 1707-1965`):** Bloqueia com `VALIDATION_ERROR` se já existir reserva para o par `(billsPocketAccountId, invoiceId)` (`lines 1780-1792`) ou `(billsPocketAccountId, transactionId)` (`lines 1891-1903`).
- **`updateReservation` (`lines 1967-2127`):** Já aceita o novo total `input.reservedAmountCents` + `expectedVersion`, calcula `deltaCents = input.reservedAmountCents - existing.reservedAmountCents` (`line 2059`), valida se `newTransactionReservedTotal > targetAmountCents` (`lines 2062-2079`) e, quando `deltaCents > 0`, valida `deltaCents` contra o saldo livre da caixinha via `assertPocketFreeBalanceAvailable` (`lines 2084-2091`).
- **`deleteReservation` (`lines 2129-2220`):** Remove a reserva com controle de concorrência otimista (`expectedVersion`) e devolve o saldo ao livre da caixinha.
- **Conclusão arquitetural:** **Nenhuma mudança de backend, banco ou contrato `CTR-001` é necessária.** Toda a lógica de soma incremental (`resultingReservedCents = currentReservedCents + addAmountCents` em centavos inteiros, `BR-001`) e a resolução da reserva existente via `useWalletOverviewQuery` (`src/web/features/wallet/use-wallet.ts:37-42`) são puramente de frontend.

---

## 3. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 1 (Tático / Melhoria de UX e correção de paridade)** — não altera regras contábeis `BR-001`–`BR-013`, não altera schema `DB-001` nem contratos de API `CTR-001`, e reutiliza exclusivamente componentes aprovados do Design System (`SegmentedControl`, `MoneyInput`, `Button`, `Sheet` em `src/web/components/ui/`).
- **Papéis da Onda 3 envolvidos:**
  - `AGT-FE-001`: atualização de `src/web/features/transactions/reservation-sheet.tsx`, passagem opcional de `onNavigateToBillsPocket` em `dashboard-page.tsx` e `extract-page.tsx` (quando aplicável), e testes de componente/unitários;
  - `AGT-QA-001`: validação E2E em `390×844` e `1920×1080`, auditoria `axe-core` WCAG 2.1 AA e verificação de zero truncamento monetário.
  - *(Não requer `AGT-UI-001` nem `AGT-BE-001`, pois `src/web/components/ui/**` e `src/server/**` permanecem intocados.)*
- **Módulos / Telas / Specs afetados:**
  - `src/web/features/transactions/reservation-sheet.tsx` (principal);
  - `src/web/features/dashboard/dashboard-page.tsx` e `src/web/features/extract/extract-page.tsx` (se optarmos por passar `onNavigateToBillsPocket` ou delegar o lookup da reserva existente ao próprio `ReservationSheet`);
  - Superfícies beneficiadas: `/carteira`, `/cartoes`, `/painel`, `/extrato` (Mobile `390×844` e Desktop `1920×1080`);
  - **Offline / A11y:** Mantém bloqueio de submissão duplicada (`useSubmissionGuard`), `role="dialog"`, `aria-modal="true"`, navegação por setas no `SegmentedControl` (`DS-A11Y-001`), `role="alert"` em erros inline e `tabular-nums` sem `ellipsis` (`DS-TOK-006`).

### Matriz de Casos de Borda Obrigatórios

| Caso de borda | Estado de entrada | Comportamento esperado |
| :--- | :--- | :--- |
| **1. Item sem reserva** | `currentReservedCents === 0`, `remainingToReserveCents === amountCents` | Exibe `Já reservado: R$ 0,00`, `Falta reservar: R$ <total>` e `Livre na Caixinha: R$ <livre>`. Sem `SegmentedControl` (adicionar e definir total são equivalentes). Campo inicia em `amountCents` (ou fluxo direto atual) com atalhos `100%`, `50%` e, se `0 < pocketFreeCents < amountCents`, atalho `+ Livre` / `Usar livre`. |
| **2. Item parcialmente reservado** | `0 < currentReservedCents < amountCents`, `remainingToReserveCents > 0` | Exibe `Já reservado`, `Falta reservar` (destaque `semantic.warning`) e `Livre na Caixinha`. Exibe `SegmentedControl` com **`Adicionar`** (padrão) e **`Definir total`**. No modo `Adicionar`, o `MoneyInput` inicia em `R$ 0,00`, permite digitar `25,00`, exibe pré-visualização `Novo total: R$ 373,60 · Restará R$ 126,40` (ou `100% reservada`) e envia `PATCH` com `reservedAmountCents = currentReservedCents + addAmountCents`. |
| **3. Item 100% reservado** | `currentReservedCents >= amountCents`, `remainingToReserveCents === 0` | Exibe `Já reservado: R$ <total>`, `Falta reservar: R$ 0,00` (destaque `semantic.positive`) e `Livre na Caixinha`. Abre diretamente no modo **`Definir total`** (sem `SegmentedControl`, pois não há saldo descoberto para adicionar), permitindo reduzir (`50%` ou digitação) ou `Desreservar` com 1 clique no atalho. |
| **4. Adição `=== R$ 0,00` no modo `Adicionar`** | Usuário clica em confirmar sem digitar valor (`addAmountCents === 0`) | Bloqueia envio (sem disparar mutação) e exibe mensagem inline acionável abaixo do `MoneyInput`: *"Informe um valor maior que R$ 0,00 para adicionar à reserva, ou alterne para Definir total."* |
| **5. Valor adicionado excede o que falta reservar** | `addAmountCents > remainingToReserveCents` (ex.: falta `R$ 151,40`, usuário digita `R$ 200,00`) | Bloqueia envio com erro inline (`DS-COMP-002`): *"O valor a adicionar ultrapassa o que falta reservar (R$ 151,40)."* (`insufficientFreeBalance = false`). |
| **6. Valor adicionado excede saldo livre da caixinha** | `addAmountCents > pocketFreeCents` (ex.: livre `R$ 25,00`, usuário digita `R$ 50,00`) | Bloqueia envio com erro inline (`BR-004`): *"Saldo livre insuficiente na Caixinha de Contas (livre: R$ 25,00). Reduza o valor ou desreserve outra pendência."* + botão secundário `Gerenciar reservas na Caixinha de Contas` quando `onNavigateToBillsPocket` existir. *(Se violar ambos os limites, priorizar o limite da conta/fatura ou o menor limite de forma explícita e determinística — recomendado: validar teto da conta/fatura antes do saldo livre, espelhando `src/server/modules/wallet/service.ts:2062-2091`.)* |
| **7. Caixinha com saldo livre `R$ 0,00` em item parcial** | `pocketFreeCents === 0`, `0 < currentReservedCents < amountCents` | Ainda permite abrir o sheet, ver `Falta reservar` e alternar para `Definir total` para reduzir ou clicar em `Desreservar`. Não exibe atalho `+ Livre` quando `pocketFreeCents === 0`. |
| **8. `billsPocket === null`** | Usuário não possui Caixinha de Contas ativa | Mantém o alerta `role="alert"` atual e desabilita inputs, atalhos e CTA de confirmação. |
| **9. Zero truncamento em `390px`** | Valores elevados (ex.: `R$ 12.345,67`, `R$ 99.999,99`) em viewport `390×844` | Grade adaptativa `2 colunas + linha ampla` (`DS-TOK-006`): `Já reservado` e `Falta reservar` na linha 1 (`grid-cols-2`, com `min-w-0`), `Livre na Caixinha` em linha ampla (`col-span-2`) — zero `text-overflow: ellipsis`, zero overflow horizontal (`scrollWidth <= innerWidth`). |
| **10. Despesa já reservada aberta via Painel/Radar ou Extrato** | `target.currentReservedCents > 0` com `target.reservationId == null` | `ReservationSheet` resolve o registro real (`id`, `version`) da reserva existente via `useWalletOverviewQuery` (habilitada sob demanda apenas quando `open && target.currentReservedCents > 0 && !target.reservationId`), permitindo `Ajustar reserva`, `Adicionar`, `Definir total` (`PATCH`) e `Desreservar` (`DELETE`) sem erro de `POST` duplicado. |

### Riscos de Regressão

1. **Testes existentes do `CR-015` para fatura parcialmente reservada:**
   - `tests/components/features/wallet-page.test.tsx:780-797` e `tests/e2e/cr015-bills-pocket-list-all-reservations.spec.ts:615-662` abrem a fatura parcialmente reservada `Fatura Nubank (2026-12)` e clicam diretamente em `50%` → `Confirmar reserva` (e depois `Desreservar` → `Remover reserva`).
   - Como itens parcialmente reservados passarão a abrir no modo padrão **`Adicionar`**, o botão `50%` ficará disponível no modo **`Definir total`** (enquanto **`Desreservar`** pode permanecer acessível em ambos os modos). Será necessário atualizar esses 2 testes para selecionar `Definir total` antes de clicar em `50%` (e adicionar testes dedicados ao novo modo `Adicionar`).
2. **Troca de modo com erro ativo ou valor zerado:**
   - Ao alternar entre `Adicionar` e `Definir total`, limpar `errorMessage` e `insufficientFreeBalance`, mantendo `valueCents` coerente (`0` ao entrar em `Adicionar`, `currentReservedCents` ao entrar em `Definir total`, ou preservando o `resultingReservedCents` válido).
3. **Resolução assíncrona de `reservationId` no Painel/Radar e Extrato:**
   - Enquanto o lookup sob demanda de `useWalletOverviewQuery` estiver em `isPending` (caso o cache ainda não esteja populado), desabilitar o botão de confirmação com rótulo/estado seguro para evitar disparar `POST` antes de resolver o `reservationId`.

---

## 4. Proposta de Solução

### 4.1. Layout do Bloco de Resumo (todas as situações)

Substituir o grid 2×1 atual (`reservation-sheet.tsx:204-217`) por um bloco adaptativo 2+1 (`DS-TOK-006`):
- **Linha 1 (`grid grid-cols-2 gap-2.5`):**
  - Card 1: `Já reservado` → `formatCentsToBRL(target.currentReservedCents)` (`text-text-primary`, `money-value`, `tabular-nums`);
  - Card 2: `Falta reservar` → `formatCentsToBRL(remainingToReserveCents)` (`text-semantic-warning` se `> 0`, `text-semantic-positive` se `=== 0`, `money-value`, `tabular-nums`).
- **Linha 2 (largura total `rounded-control bg-surface-subtle border border-border-hairline px-3 py-2.5 flex items-center justify-between gap-2`):**
  - Rótulo `Livre na Caixinha` à esquerda e valor `formatCentsToBRL(pocketFreeCents)` à direita (`text-semantic-info`, `money-value`, `tabular-nums`, `shrink-0`).

### 4.2. Modo Incremental (`Adicionar`) vs. Modo Absoluto (`Definir total`)

1. **Condição de exibição do seletor de modo:**
   - Quando `target.currentReservedCents > 0 && remainingToReserveCents > 0` (item **parcialmente reservado**), exibir `SegmentedControl` (`@web/components/ui`, `size="sm"`, `fullWidth`, `label="Modo de ajuste da reserva"`) com as opções:
     - `'add'` → **`Adicionar`** (padrão ao abrir);
     - `'total'` → **`Definir total`**.
   - Quando `currentReservedCents === 0` (sem reserva) ou `remainingToReserveCents === 0` (100% reservado), operar diretamente no modo `'total'` sem exibir o seletor.
2. **Comportamento no modo `'add'` (`Adicionar`):**
   - `MoneyInput` inicia em `0` (`R$ 0,00`), com rótulo `"Valor a adicionar à reserva"` (`autoFocus` respeitando `DS-COMP-007`).
   - Cálculo determinístico em centavos inteiros:
     - `resultingReservedCents = target.currentReservedCents + addCents`
     - `resultingRemainingCents = Math.max(0, target.amountCents - resultingReservedCents)`
   - **Pré-visualização explícita antes de confirmar** (bloco discreto `rounded-control bg-surface-subtle border border-border-hairline px-3 py-2 text-xs`, exibido no modo `'add'` sempre que `addCents > 0` e dentro dos limites, ou de forma contínua mostrando `Novo total reservado`):
     - Exibe `Novo total reservado` = `formatCentsToBRL(resultingReservedCents)` (`tabular-nums`, `font-bold`) e status complementar:
       - Se `resultingRemainingCents === 0`: `100% reservada` (`text-semantic-positive`);
       - Se `resultingRemainingCents > 0`: `Faltará ${formatCentsToBRL(resultingRemainingCents)}` (`text-text-secondary`).
   - **Atalhos rápidos no modo `'add'`:**
     - Se `pocketFreeCents > 0 && pocketFreeCents < remainingToReserveCents`: botão **`+ Livre (${formatCentsToBRL(pocketFreeCents)})`** → preenche `addCents = pocketFreeCents`;
     - Se `pocketFreeCents >= remainingToReserveCents && remainingToReserveCents > 0`: botão **`Completar (${formatCentsToBRL(remainingToReserveCents)})`** → preenche `addCents = remainingToReserveCents`;
     - Botão **`Desreservar`** (quando `hasExistingReservation`) → alterna para `'total'` com `valueCents = 0`, trocando o CTA para `Remover reserva` (fluxo seguro em 2 passos, sem exclusão acidental).
   - **CTA de confirmação no modo `'add'`:**
     - Rótulo claro e previsível (`DS-PRIN-001` Previsibilidade): `Adicionar à reserva` (ou `Confirmar reserva`).
     - Envia `PATCH /api/v1/reservations/:id` com `{ reservedAmountCents: resultingReservedCents, expectedVersion }` e toast informativo: `"+R$ 25,00 adicionados · Reserva de <descrição> agora em R$ 373,60."`.
3. **Comportamento no modo `'total'` (`Definir total`):**
   - Preserva integralmente o fluxo atual (`MoneyInput` com valor total desejado, atalhos `100%`, `50%`, e `Desreservar` quando `hasExistingReservation`; adicionalmente, para item sem reserva com `0 < pocketFreeCents < target.amountCents`, opcional atalho `Usar livre (${formatCentsToBRL(pocketFreeCents)})`).
   - Quando `target.currentReservedCents > 0` e `valueCents !== target.currentReservedCents`, exibe pré-visualização curta do efeito (`Reduzir em R$ X`, `Aumentar em R$ X` ou `Reserva será removida (libera R$ Y na Caixinha)`).

### 4.3. Resolução da Reserva Existente nas 4 Superfícies

- Em `ReservationSheet`, quando `open && target && target.currentReservedCents > 0 && (!target.reservationId || !target.reservationVersion)`, ativar `useWalletOverviewQuery(6)` sob demanda (com opção `enabled`) para localizar a reserva correspondente em `walletData.reservations` pelo `billsPocket.id` + (`transactionId` ou `invoiceId`), resolvendo `resolvedReservationId` e `resolvedReservationVersion`.
- Passar `onNavigateToBillsPocket={() => onNavigate('/carteira')}` também em `dashboard-page.tsx` e `extract-page.tsx` (quando `onNavigate` estiver disponível), completando a paridade com `cards-page.tsx`.

### 4.4. Alternativa Considerada (e por que foi descartada)

- **Alternativa:** Manter apenas o campo de valor total e adicionar botões `+ R$ 10`, `+ R$ 50`, `+ R$ 100`.
  - *Trade-off:* Não resolve o caso real de valores quebrados livres na caixinha (ex.: `R$ 25,00`, `R$ 47,83` vindos de rendimento ou sobra) e obriga o usuário a continuar fazendo contas mentais. O modo `Adicionar` com `SegmentedControl` + atalho `+ Livre` / `Completar` resolve 100% dos valores exatos em 1 a 2 toques.

---

## 5. Critérios Objetivos de Aceitação

- [x] **Exibição de "Falta reservar":** Em todas as 4 superfícies (Carteira, Cartões/Faturas, Painel/Radar e Extrato), `ReservationSheet` exibe explicitamente `Já reservado`, `Falta reservar` e `Livre na Caixinha` em `tabular-nums`, sem truncamento (`ellipsis`) e sem overflow horizontal em `390×844` e `1920×1080` (inclusive com valores `≥ R$ 10.000,00`).
- [x] **Modo incremental para itens parcialmente reservados:** Ao abrir `ReservationSheet` para despesa ou fatura parcialmente reservada (ex.: total `R$ 500,00`, já reservado `R$ 348,60`, livre `R$ 25,00`), o controle segmentado abre em **`Adicionar`** com `MoneyInput` em `R$ 0,00`; ao informar `25,00` (ou tocar em `+ Livre (R$ 25,00)`), exibe a pré-visualização `Novo total reservado: R$ 373,60` e `Faltará R$ 126,40`, enviando `PATCH /api/v1/reservations/:id` com `reservedAmountCents: 37360`.
- [x] **Preservação de definir total, reduzir e desreservar (`BR-004`, `REQ-006`):** No modo **`Definir total`** (para itens parcialmente reservados) e no fluxo direto (para itens sem reserva ou 100% reservados), o usuário consegue definir qualquer valor total válido, reduzir a reserva (`PATCH`) ou desreservar completamente (`DELETE`).
- [x] **Validações inline e casos de borda (`DS-COMP-002`, `DS-PRIN-001`):**
  - Bloqueia adição `=== R$ 0,00` com mensagem inline;
  - Bloqueia adição maior que `Falta reservar` com mensagem inline explícita;
  - Bloqueia adição maior que `Livre na Caixinha` com mensagem inline explícita e atalho para a Caixinha de Contas quando disponível;
  - Itens 100% reservados abrem diretamente em `Definir total` com `Falta reservar: R$ 0,00` em `semantic.positive` e sem exibir a aba `Adicionar`.
- [x] **Paridade em Painel/Radar e Extrato:** Abrir `Ajustar reserva` de uma despesa já reservada no Painel/Radar ou no Extrato resolve corretamente `reservationId`/`reservationVersion`, exibe o título `Ajustar reserva`, permite adicionar/reduzir (`PATCH`) e desreservar (`DELETE`) sem erro de reserva duplicada.
- [x] **Testes automatizados e CI (`GOV-CI-001`):**
  - Testes de componente cobrindo `ReservationSheet` nos 3 estados (sem reserva, parcial, 100%), modo `Adicionar` + atalhos `+ Livre`/`Completar`, validações de excesso (saldo livre e restante), alternância para `Definir total` e resolução de reserva no Extrato/Painel;
  - Testes E2E (Playwright `390×844` e `1920×1080`) validando adição incremental em reserva parcial, pré-visualização, zero truncamento monetário e zero violações `axe-core` WCAG 2.1 AA;
  - Os 4 portões do CI (`GOV-CI-001`: docs/lint/typecheck, testes unitários/componente, integração Postgres e E2E Playwright) passando verdes.

---

## 6. Verificação e Fechamento

- **Data de verificação:** `2026-12-30`
- **Branch:** `fix/cr-018-reservation-sheet-incremental-amount`
- **Commits entregues:**
  - `008621b` — `docs(cr): registrar CR-018 aprovado para melhoria de UX no diálogo de Ajustar reserva`
  - `3aa95ca` — `fix(reservas): exibe quanto falta reservar, modo incremental de adição e paridade no ReservationSheet (CR-018)` (`AGT-FE-001`)
  - `21911f8` — `test(e2e): auditar modo incremental, Falta reservar e paridade no ReservationSheet (CR-018)` (`AGT-QA-001`)
- **Parecer Independente (`AGT-QA-001`):** **Aprovado** (0 defeitos em `src/**` ou `docs/**`; 0 violações críticas/sérias `axe-core` WCAG 2.1 AA em `iphone-390` `390×844` e `desktop-1920` `1920×1080`; 0 truncamento monetário inclusive para valores `>= R$ 10.000,00`).
- **Evidências dos 4 Portões do CI (`GOV-CI-001`):**
  - **Portão 1:** `python3 scripts/validate-docs.py --strict-approved` (29 docs canônicos / 63 arquivos Markdown OK), `npm run typecheck` (0 erros) e `npm run lint` (0 erros/avisos).
  - **Portão 2:** `npm run test:unit` (19 arquivos / 95 testes) e `npm run test:components` (25 arquivos / 148 testes, incluindo `reservation-sheet.test.tsx` e `wallet-page.test.tsx`).
  - **Portão 3:** `npm run test:integration` em PostgreSQL 16 efêmero (14 arquivos / 62 testes).
  - **Portão 4:** `npm run build` (Worker + Client OK) e `npm run test:e2e` Playwright em `iphone-390` e `desktop-1920` (`177 passed, 1 skipped, 0 failed`, incluindo `cr018-reservation-sheet-incremental-amount.spec.ts` e atualização compatível de `cr015-bills-pocket-list-all-reservations.spec.ts`).
