---
doc_id: CR-017
title: Ajustes de hierarquia visual em /carteira (Rendimentos abaixo de Patrimônio e separação clara entre caixinhas)
status: verified
normative: false
owner_scope: change-management
change_level: 1
depends_on:
  - GOV-006
  - UX-002
last_updated: 2026-12-29
---

# Solicitação de Mudança `CR-017` — Ajustes de hierarquia visual em `/carteira` (`Rendimentos` abaixo de `Patrimônio` e separação clara entre caixinhas)

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** UI Mobile iOS PWA (`390×844`) e Desktop (`1920×1080`) na rota `/carteira` (`Contas & Caixinhas`).
- **Sintomas observados:**
  1. **Posicionamento do card `Rendimentos da carteira`:** Após a entrega do `CR-016` (`0975416`), o card `WalletYieldsCard` ficou no topo da coluna direita (acima de `Reserva & Metas`). No Mobile (`390px`), isso o empurra para depois de `Contas operacionais` e `Caixinha de Contas`, distante de `Patrimônio total`; no Desktop, separa os dois cards consolidados em colunas distintas.
  2. **Falta de divisão visual clara entre caixinhas em `Reserva & Metas`:** Todas as caixinhas (`Reserva de Emergência`, `Caixinhas de Meta`) estão empilhadas dentro de um único `<Card>` usando `divide-y divide-border-hairline` entre uma caixinha e outra — exatamente a mesma linha fina `border-t border-border-hairline` usada **dentro** de cada caixinha entre o título e a grade de KPIs. Visualmente, o separador interno e o separador externo têm o mesmo peso, dificultando distinguir onde termina uma caixinha e começa a próxima.
- **Comportamento esperado:**
  1. O card **`Rendimentos da carteira`** deve ficar **logo abaixo do card `Patrimônio total`** (na coluna esquerda do Desktop, antes de `Contas operacionais` e `Caixinha de Contas`, e como 2º card no Mobile `390px`).
  2. Em **`Reserva & Metas`**, cada caixinha deve ter **separação visual inequívoca** em relação às demais: cabeçalho de seção (`Reserva & Metas` + badge `CDI X,XX% a.a.`) seguido de **1 `<Card>` individual por caixinha** (com espaçamento `space-y-3` entre eles sobre `surface.canvas`, sem cards aninhados `DS-COMP-004`, no mesmo padrão do card próprio da `Caixinha de Contas`), com o bloco de KPIs agrupado em superfície sutil `rounded-control bg-surface-subtle p-3` sem linha horizontal interna competindo com bordas.

---

## 2. Causa-Raiz Comprovada no Código

1. **[`src/web/features/wallet/wallet-page.tsx`](../../src/web/features/wallet/wallet-page.tsx):**
   - **Linhas 440–524 e 752–767:** `<WalletYieldsCard />` está renderizado na coluna direita (linhas 754–766) em vez de logo após o `<Card variant="hero-liquidity" aria-label="Patrimônio consolidado">` (linha 524).
   - **Linhas 768–926:** `<Card aria-label="Reserva de emergência e caixinhas de meta">` envolve todas as caixinhas em `<div className="divide-y divide-border-hairline">` (linha 789), enquanto cada caixinha usa `<div className="grid grid-cols-2 gap-3 pt-3 border-t border-border-hairline">` (linha 875), gerando linhas horizontais idênticas dentro e entre os itens.
2. **[`docs/design/03-screens-and-interaction-specs.md`](../design/03-screens-and-interaction-specs.md) (`UX-002`, `UX-SCR-003`, linha 66):**
   - Descreve `Rendimentos da carteira` como *"posicionado no topo da coluna direita no Desktop (acima de `Reserva & Metas`)"* e deve ser alinhado para *"posicionado logo abaixo do card `Patrimônio total` (na coluna esquerda no Desktop e como 2º card no fluxo linear do Mobile `390px`)"*.

---

## 3. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 1 (Tático)** — não altera regras de negócio (`BR-*`), contratos de API (`CTR-*`), banco de dados (`DB-*`) nem tokens/componentes base do Design System (`DS-001`/`DS-002`). Inclui alinhamento pontual de 1 frase em `UX-002` (`UX-SCR-003` linha 66) para manter paridade documental.
- **Papéis da Onda 3 envolvidos:** `AGT-FE-001` (ajuste de layout em `wallet-page.tsx` + teste de regressão de ordem/estrutura) e `AGT-QA-001` (validação visual/DOM em `390×844` e `1920×1080` + `axe-core` + 4 portões do CI). **`AGT-UI-001` e `AGT-BE-001` não são necessários.**
- **Módulos / Telas afetados:** apenas [`src/web/features/wallet/wallet-page.tsx`](../../src/web/features/wallet/wallet-page.tsx) e testes de frontend/E2E correspondentes (`tests/components/features/wallet-page.test.tsx`, `tests/e2e/cr016-wallet-yield-overview.spec.ts` / `tests/e2e/wallet.spec.ts`).
- **Riscos de regressão:** baixíssimo; todas as props, ações (`openAccountActions`, `openNewAccount`), fórmulas e acessibilidade (`aria-label` da seção `Reserva de emergência e caixinhas de meta`, `DS-TOK-006`) permanecem preservados.

---

## 4. Proposta de Solução

1. **Paridade documental (`UX-002`):** atualizar a linha 66 de [`docs/design/03-screens-and-interaction-specs.md`](../design/03-screens-and-interaction-specs.md) (`UX-SCR-003`) registrando o posicionamento de `Rendimentos da carteira` logo abaixo de `Patrimônio total` e os cards individuais por caixinha em `Reserva & Metas`.
2. **Reposicionamento de `WalletYieldsCard` ([`wallet-page.tsx`](../../src/web/features/wallet/wallet-page.tsx)):**
   - Mover `<WalletYieldsCard ... />` das linhas 754–766 para imediatamente após o fechamento do card `Patrimônio consolidado` (linha 524), antes de `Contas operacionais` (linha 526).
3. **Separação clara entre caixinhas em `Reserva & Metas` ([`wallet-page.tsx`](../../src/web/features/wallet/wallet-page.tsx)):**
   - Transformar o container externo de `Reserva & Metas` em uma `<section aria-label="Reserva de emergência e caixinhas de meta" className="space-y-3">` com cabeçalho limpo (`<h2>Reserva & Metas</h2>` + `<Badge variant="info">CDI X,XX% a.a.</Badge>`);
   - Quando `pockets.length === 0`, manter 1 `<Card>` com o estado vazio atual;
   - Quando `pockets.length > 0`, renderizar **cada caixinha em seu próprio `<Card>`** (com `p-4 sm:p-5 space-y-3`), agrupando os 4 KPIs da caixinha em `<div className="grid grid-cols-2 gap-3 rounded-control bg-surface-subtle p-3">` (removendo o `border-t border-border-hairline`), garantindo separação inequívoca entre caixinhas sem aninhar cards (`DS-COMP-004`) e mantendo `money-value whitespace-nowrap` (`DS-TOK-006`).

---

## 5. Critérios Objetivos de Aceitação

- [x] Em `/carteira`, tanto em Mobile (`390×844`) quanto em Desktop (`1920×1080`), o card **`Rendimentos da carteira`** aparece **imediatamente abaixo do card `Patrimônio total`** (e acima de `Contas operacionais` na coluna esquerda do Desktop).
- [x] Em **`Reserva & Metas`**, cada caixinha ativa é exibida em seu próprio `<Card>` separado por espaçamento visível (`space-y-3`) abaixo do cabeçalho de seção (`Reserva & Metas` + badge `CDI`), com os KPIs agrupados em `bg-surface-subtle rounded-control` e **zero cards aninhados (`DS-COMP-004`)**.
- [x] `UX-002` (`UX-SCR-003`) atualizado e validado com `python3 scripts/validate-docs.py --strict-approved` + revisão `doc-guardian`.
- [x] Testes de regressão (componente + E2E em `390×844` e `1920×1080`) validando a ordem `Patrimônio total` → `Rendimentos da carteira` e a renderização individual por caixinha.
- [x] 4 portões do CI (`GOV-CI-001`) verdes sem violações `axe-core`.

---

## 6. Verificação e Fechamento

- **Status final:** `verified` (branch `fix/cr-017-wallet-yields-card-below-patrimony`, pronta para PR em `main`).
- **Commits da entrega:**
  - `780bb9f` — `docs(ux): registrar CR-017 e alinhar hierarquia de /carteira em UX-002` (`AGT-GOV-001` / `doc-guardian` + `validate-docs.py --strict-approved` e `--impact UX-002`).
  - `3bcfe88` — `fix(carteira): reposiciona Rendimentos abaixo de Patrimônio e separa caixinhas em cards individuais (CR-017)` (`AGT-FE-001`).
  - `d7d66b4` — `test(e2e): auditar hierarquia de Rendimentos e cards individuais de caixinhas em /carteira (CR-017)` (`AGT-QA-001`).
- **Parecer `AGT-QA-001`:** **Aprovado** (0 defeitos críticos, 0 sérios, 0 ressalvas).
- **Evidências dos 4 portões do CI (`GOV-CI-001`):**
  1. **Documentação:** `python3 scripts/validate-docs.py --strict-approved` verde (`29 documentos canônicos e 62 arquivos Markdown validados`).
  2. **Estático + Unit + Componentes:** `typecheck` (0 erros), `lint` (0 erros/avisos), `test:unit` (19 arquivos / 95 testes), `test:components` (24 arquivos / 140 testes, incluindo regressão CR-017 em `wallet-page.test.tsx`).
  3. **Integração PostgreSQL 16 + Build:** `test:integration` (14 arquivos / 62 testes em `postgres:16-alpine`), `build` (Worker + Client compilados com sucesso).
  4. **E2E + Acessibilidade (`axe-core` WCAG 2.1 AA):** `npm run test:e2e` em `iphone-390` (`390×844`) e `desktop-1920` (`1920×1080`) com **173 passed, 1 skipped, 0 failed** (incluindo `tests/e2e/cr017-wallet-yields-hierarchy-and-pockets.spec.ts` com 0 violações `axe-core`).
