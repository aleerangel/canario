---
doc_id: CR-005
title: Impedir auto-zoom do iOS Safari ao focar campos de texto, busca e seletores mobile
status: approved
normative: false
owner_scope: change-management
change_level: 1
depends_on:
  - GOV-006
  - DS-001
  - DS-002
  - PRD-004
last_updated: 2026-12-28
---

# Solicitação de Mudança `CR-005` — Impedir auto-zoom do iOS Safari ao focar campos de formulário

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** iOS Safari PWA (`390×844` / iPhone) ao abrir o teclado em formulários (ex.: `TransactionSheet` ao focar o campo **Descrição**, busca no Extrato/Comercial, campos de Configurações e seletores nativos em Notificações).
- **Sintoma observado:** Ao tocar no campo **Descrição** (`Ex.: Supermercado, Aluguel, Salário...`), o iOS Safari aplica zoom automático no viewport, cortando a borda esquerda dos rótulos (`"Valor"` → `"alor"`, `"Descrição"` → `"escrição"`, `"Conta"` → `"onta"`) e forçando o usuário a desfazer o zoom manualmente após fechar o teclado.
- **Comportamento esperado:**
  - Conforme [`PRD-004`](../product/04-non-functional-and-migration.md) (qualidade PWA iOS e acessibilidade WCAG 2.1 AA) e [`DS-002`](../design/04-component-catalog-and-states.md), focar qualquer campo de texto, área de texto, busca ou seletor nativo no iPhone deve abrir o teclado mantendo escala `1:1` (zero auto-zoom e zero corte horizontal), **sem** desabilitar o zoom manual de acessibilidade (`user-scalable=no` / `maximum-scale=1` é proibido por WCAG 2.1 AA `1.4.4` e falha no `axe-core`).

---

## 2. Causa-Raiz Comprovada no Código

O WebKit / iOS Safari aplica zoom automático sempre que um elemento `<input>`, `<textarea>` ou `<select>` recebe foco com `font-size` computado **inferior a `16px` (`1rem`)**. A inspeção em modo somente-leitura identificou `text-sm` (`14px` / `0.875rem`) em todos os campos de texto e seletores nativos do app:

1. **Componentes base do Design System (`src/web/components/ui/field.tsx`):**
   - `TextInput` (linha `180`): aplica `'text-sm font-medium text-text-primary placeholder:text-text-muted'` (`14px`) no `<input>` usado em `TransactionSheet`, `TransferSheet`, `AccountSheet`, `CardSheet`, `SaleSheet`, `ExtractPage`, etc.
   - `Textarea` (linha `268`): aplica `'text-sm font-medium text-text-primary placeholder:text-text-muted resize-y'` (`14px`).
   - *(Observação: `MoneyInput` em `src/web/components/ui/money-input.tsx` utiliza `text-2xl` / `24px`, motivo pelo qual o campo **Valor** não dispara zoom, apenas **Descrição** e demais campos `text-sm`.)*
2. **Inputs e selects nativos em telas de feature:**
   - `src/web/features/settings/settings-page.tsx` (linhas `250` e `276`): dois `<input type="text">` com `text-sm` (`14px`).
   - `src/web/features/commercial/commercial-page.tsx` (linhas `615`, `772` e `890`): três `<input type="search">` com `text-sm` (`14px`).
   - `src/web/features/notifications/notifications-page.tsx` (linhas `367`, `407` e `447`): três `<select>` nativos com `text-sm` (`14px`).
3. **Viewport (`index.html`, linhas `5–8`):**
   - Mantém corretamente `width=device-width, initial-scale=1.0, viewport-fit=cover` (preservando zoom manual acessível WCAG 2.1 AA).

---

## 3. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 1 (Tático / Bug iOS PWA)** — não altera regras de negócio (`BR-*`), contratos de API (`CTR-*`) nem tokens de cor (`DS-001`).
- **Papéis da Onda 3 envolvidos:**
  - `AGT-UI-001` (`src/web/components/ui/field.tsx`, `src/web/styles/tokens.css` e testes em `tests/components/ui/`): elevar o tamanho de fonte de `TextInput` e `Textarea` para `text-base lg:text-sm` (`16px` no mobile `< lg`, preservando `14px` no desktop `>= lg`) e adicionar salvaguarda em `@layer base` no `tokens.css` para que inputs/textareas/selects nativos sem classe utilitária tenham padrão `16px` em mobile (sem sobrescrever `text-2xl` do `MoneyInput`).
  - `AGT-FE-001` (`src/web/features/settings/settings-page.tsx`, `src/web/features/commercial/commercial-page.tsx`, `src/web/features/notifications/notifications-page.tsx`): atualizar os inputs/selects nativos dessas telas de `text-sm` para `text-base lg:text-sm`.
  - `AGT-QA-001` (`tests/e2e/**`): adicionar asserção automatizada em Playwright (`390×844`) verificando que todos os `<input>`, `<textarea>` e `<select>` visíveis em formulários/sheets (incluindo `TransactionSheet` e `/configuracoes`) possuem `font-size >= 16px`, além de validar `axe-core` WCAG 2.1 AA (confirmando que `meta[name="viewport"]` continua sem `maximum-scale=1` / `user-scalable=no`).
- **Módulos / Telas / Specs afetados:**
  - Todos os formulários e sheets (`TransactionSheet`, `SaleSheet`, `AccountSheet`, `CardSheet`, `TransferSheet`, `Extrato`, `Comercial`, `Notificações`, `Configurações`) em viewport mobile `< 1024px`.
  - Desktop (`>= 1024px`) permanece visualmente idêntico (`14px` via `lg:text-sm`).
- **Riscos de regressão:**
  - **Sobrescrita indevida do `MoneyInput`:** qualquer regra global em `tokens.css` deve ficar estritamente dentro de `@layer base` (menor prioridade que utilitários Tailwind v4) para jamais reduzir o `text-2xl` (`24px`) do `MoneyInput`.
  - **Quebra de layout horizontal em campos estreitos (`390px`):** `16px` ocupa ~14% mais largura de texto que `14px`; verificar que `min-w-0` e placeholders nos campos de busca e selects (`min-w-[96px]`) continuam sem overflow horizontal (`scrollWidth <= clientWidth`).

---

## 4. Proposta de Solução

1. **Design System (`src/web/components/ui/field.tsx` e `src/web/styles/tokens.css`):**
   - Em `TextInput` (`field.tsx:180`) e `Textarea` (`field.tsx:268`), trocar `text-sm` por `text-base lg:text-sm` (`16px` em mobile `< 1024px`, `14px` em desktop).
   - Em `src/web/styles/tokens.css`, dentro de `@layer base`, adicionar salvaguarda responsiva para mobile (`@media (max-width: 1023px)`):
     ```css
     @media (max-width: 1023px) {
       input:not([type='checkbox']):not([type='radio']):not([type='range']),
       textarea,
       select {
         font-size: 1rem;
       }
     }
     ```
2. **Campos nativos em features (`src/web/features/**`):**
   - Trocar `text-sm` por `text-base lg:text-sm` em:
     - `src/web/features/settings/settings-page.tsx` (linhas `250`, `276`);
     - `src/web/features/commercial/commercial-page.tsx` (linhas `615`, `772`, `890`);
     - `src/web/features/notifications/notifications-page.tsx` (linhas `367`, `407`, `447`).
3. **Integridade do `index.html`:**
   - **Não** adicionar `maximum-scale=1` nem `user-scalable=no` em `<meta name="viewport">`, preservando conformidade WCAG 2.1 AA (`1.4.4 Resize Text`) e aprovação no `axe-core`.
4. **Teste de regressão (`AGT-QA-001`):**
   - Asserção E2E em viewport `390×844` validando `parseFloat(getComputedStyle(el).fontSize) >= 16` nos campos de formulário (`TransactionSheet`, `/configuracoes`, `/notificacoes` e busca) e ausência de overflow horizontal (`document.documentElement.scrollWidth <= window.innerWidth`).

> **Alternativa descartada:** inserir `maximum-scale=1, user-scalable=no` em `index.html` bloqueia zoom assistivo de usuários com baixa visão, viola WCAG 2.1 AA (`PRD-004` / `DS-001`) e quebra o portão `axe-core` do CI.

---

## 5. Critérios Objetivos de Aceitação

- [ ] Em Mobile (`390×844`), `getComputedStyle(el).fontSize` é `>= 16px` em `TextInput`, `Textarea` (`field.tsx`), nos inputs de `/configuracoes` e `/comercial`, e nos `<select>` de `/notificacoes`, eliminando o auto-zoom do iOS Safari ao abrir o teclado.
- [ ] `MoneyInput` preserva seu tamanho de destaque (`24px` / `text-2xl`) sem sofrer regressão pela regra de `@layer base`.
- [ ] Em Desktop (`1920×1080`), os campos preservam `14px` (`lg:text-sm`) sem alteração visual indesejada.
- [ ] `index.html` permanece sem `user-scalable=no` e sem `maximum-scale=1`, mantendo conformidade WCAG 2.1 AA.
- [ ] Teste de regressão automatizado valida `font-size >= 16px` em `390×844` e ausência de overflow horizontal nos formulários afetados.
- [ ] Os 4 portões do CI (`GOV-CI-001`) passam sem violações `axe-core`.

---

## 6. Verificação e Fechamento

*(Preenchido após execução e parecer do `AGT-QA-001` ao marcar `status: verified`.)*
