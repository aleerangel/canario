---
doc_id: CR-004
title: Botão central elevado com BrandMark + badge "+" e abas inferiores mobile em negrito com maior contraste
status: verified
normative: false
owner_scope: change-management
change_level: 1
depends_on:
  - GOV-006
  - DS-001
  - DS-002
  - UX-001
last_updated: 2026-12-28
---

# Solicitação de Mudança `CR-004` — Botão central elevado com `BrandMark` + badge `+` e abas inferiores mobile em negrito

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** Navegação inferior mobile iOS Safari PWA (`390×844` / `< lg`) em [`AppShell`](../../src/web/components/ui/app-shell.tsx).
- **Sintoma / Oportunidade observada em uso real:**
  1. Na navegação mobile autenticada, a identidade visual do Canário (`BrandMark` vetorial introduzido no `CR-002`) não aparece no chrome principal, deixando o botão central `+` genérico (`h-12 w-12` azul sólido apenas com `PlusIcon`).
  2. Os 4 botões das abas inferiores (`Painel`, `Extrato`, `Carteira`, `Planejar`) apresentam traço fino (`strokeWidth={1.8}`) e rótulos `font-semibold` em `text-text-muted`, perdendo presença e legibilidade em uso mobile (especialmente ao ar livre ou com brilho reduzido).
- **Comportamento esperado (validado em protótipo interativo):**
  - Substituir o visual do FAB central mobile pelo desenho **B1 (Squircle elevado `52×52px` com `BrandMark` + badge `+` centralizado na borda inferior)** e reforçar o peso/contraste das 4 abas inferiores (**Negrito + Contraste**), mantendo 100% da arquitetura de 4 abas + ação rápida central (`UX-IA-001`, `UX-IA-002`), o `aria-label="Nova ação rápida"`, os alvos de toque `≥ 44px` e o uso estrito de tokens de [`DS-001`](../design/01-visual-identity-and-tokens.md) (`tokens.css`).

---

## 2. Diagnóstico Comprovado no Código

- **`src/web/components/ui/app-shell.tsx` (linhas `80–93`):**
  - `MOBILE_LEFT_TABS` e `MOBILE_RIGHT_TABS` instanciam os ícones estaticamente (`size={19}`) sem variação de `strokeWidth` entre estado ativo e inativo.
- **`src/web/components/ui/app-shell.tsx` (linhas `376–426`):**
  - As 4 abas renderizam com `text-xs font-semibold` e cor inativa `text-text-muted` (linhas `389–390` e `417–418`).
  - O botão central (linhas `399–406`) renderiza `h-12 w-12 rounded-fab bg-accent-solid` com `<PlusIcon size={22} strokeWidth={2.2} />`.
- **`src/web/components/ui/icons.tsx` (linhas `8–34`):**
  - `BaseIcon` fixa `strokeWidth={1.8}` por padrão (aceitando override via `...props`).
- **`src/web/components/ui/brand-mark.tsx` (linhas `14–92`):**
  - `BrandMark` já exporta o vetor oficial do canário com gradiente `--color-accent-interactive` → `--color-semantic-positive` sobre `--color-surface-canvas` usando `viewBox="0 0 512 512"`, porém ainda não aceita prop opcional de enquadramento (`viewBox` ou variante compacta/cropped) para preencher com destaque um botão de `52×52px`.
- **`src/web/styles/tokens.css` (linhas `23–36`, `73`, `83`, `97–101`):**
  - Já disponibiliza todos os tokens necessários (`--color-surface-canvas`, `--color-surface-chrome`, `--color-accent-solid`, `--color-accent-interactive`, `--color-semantic-positive`, `--color-text-secondary`, `--color-text-on-accent` e `--brand-mark-gradient`), sem necessidade de criar cores hexadecimais fora de `tokens.css` (`DS-GOV-001`).

---

## 3. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 1 (Tático / Refinamento Visual de UI)** — não altera regras de negócio (`BR-*`), contratos de API (`CTR-*`), rotas (`UX-IA-001`) nem o catálogo de ações rápidas (`UX-IA-002`).
- **Papéis da Onda 3 envolvidos:**
  - `AGT-UI-001` (dono exclusivo de `src/web/styles/tokens.css` e `src/web/components/ui/**`): evoluir `BrandMark` (enquadramento opcional), adicionar classe/token utilitário de anel/glow em `tokens.css` (se necessário, sem hex fora de `tokens.css`) e atualizar o FAB central + abas inferiores em `src/web/components/ui/app-shell.tsx`, além dos testes de componente de UI (`tests/components/ui/**`).
  - `AGT-QA-001`: validar regressão visual e acessibilidade (`axe-core` WCAG 2.1 AA) em `390×844` (Mobile) e `1920×1080` (Desktop, garantindo zero impacto na Sidebar desktop).
- **Módulos / Telas / Specs afetados:**
  - Exclusivamente o chrome mobile em `AppShell` (`lg:hidden`), refletido automaticamente em todas as rotas autenticadas (`/painel`, `/extrato`, `/carteira`, `/planejar`, `/comercial`, `/notificacoes`, `/configuracoes`, `/retrospectiva`).
  - Desktop (`>= lg`) permanece inalterado.
- **Riscos de regressão:**
  - **Sobreposição no último item de listas mobile:** o FAB sobe levemente (`-mt-3.5` / `~14px`) acima da borda superior da barra inferior; verificar se `pb-24` em `<main>` (`app-shell.tsx:367`) mantém folga suficiente em todas as telas sem cobrir ações inferiores.
  - **Acessibilidade e testes existentes:** preservar exatamente `aria-label="Nova ação rápida"` no botão central, `aria-current="page"` nas abas ativas e `aria-hidden="true"` no `BrandMark` e no badge `+` decorativo para não quebrar seletores de testes nem leitores de tela.
  - **Safe Area iOS (`safe-area-bottom-nav`):** garantir que o badge `+` na borda inferior (`-bottom-2`) nunca fique cortado nem encoste na *Home Indicator* do iPhone.

---

## 4. Proposta de Solução

1. **Enquadramento compacto opcional no `BrandMark` (`src/web/components/ui/brand-mark.tsx`):**
   - Adicionar prop opcional `crop?: 'default' | 'fab'` (padrão `'default'` preservando `viewBox="0 0 512 512"` em Login/Sidebar; `'fab'` aplicando `viewBox="72 96 368 340"` para preencher o botão central com presença nítida).
2. **Tokens/utilitários de acabamento do FAB (`src/web/styles/tokens.css`):**
   - Definir utilitário/sombra semântica em `tokens.css` para o anel gradiente (`--brand-mark-gradient` já existente) e glow suave Cobalto/Esmeralda do FAB elevado, mantendo 100% das cores centralizadas em `tokens.css` (`DS-GOV-001`).
3. **FAB Central B1 no `AppShell` (`src/web/components/ui/app-shell.tsx`):**
   - Dimensões `h-[52px] w-[52px]`, elevação `-mt-3.5`, formato squircle (`rounded-[16px]` externo / `rounded-[14.5px]` interno), anel gradiente `1.5px` (`--brand-mark-gradient`), fundo `--color-surface-canvas` com `<BrandMark crop="fab" aria-hidden="true" />`.
   - Badge circular `+` (`h-[18px] w-[18px]`, `bg-accent-solid`, `text-text-on-accent`, anel de recorte `ring-2` no tom da barra inferior) centralizado na borda inferior (`left-1/2 -translate-x-1/2 -bottom-2`, `aria-hidden="true"`).
   - Preservar `aria-label="Nova ação rápida"`, `onClick={onQuickAction}`, `pressable` e foco visível (`focus-visible`).
4. **Abas Inferiores Mobile — Negrito + Contraste (`src/web/components/ui/app-shell.tsx`):**
   - Renderizar os ícones das 4 abas mobile com `size={20}` e `strokeWidth={active ? 2.5 : 2.3}`.
   - Atualizar a tipografia dos rótulos para `font-bold` (`700`) no estado inativo e `font-extrabold` (`800`) no estado ativo (`text-xs`, preservando mínimo `12px` de `DS-TOK-006`).
   - Elevar a cor das abas inativas de `text-text-muted` para `text-text-secondary` (`#B2B7C4`), mantendo `text-accent-interactive` (`#4C8DFF`) na aba ativa.

---

## 5. Critérios Objetivos de Aceitação

- [x] Em Mobile (`390×844`), o botão central da barra inferior exibe o squircle elevado `52×52px` com anel gradiente Cobalto → Esmeralda, `BrandMark` com enquadramento fechado (`crop="fab"`) e badge circular `+` cobalto centralizado na borda inferior, abrindo o `QuickActionSheet` ao toque.
- [x] Em Mobile (`390×844`), as 4 abas inferiores (`Painel`, `Extrato`, `Carteira`, `Planejar`) exibem ícones com `strokeWidth` reforçado (`2.3` inativo / `2.5` ativo), texto em negrito (`font-bold` / `font-extrabold`) e cor inativa `text-text-secondary` (ativa `text-accent-interactive`), mantendo `min-h-11` (`≥ 44px`) e `text-xs` (`12px`).
- [x] Nenhuma cor hexadecimal é introduzida em componentes TSX (`src/web/components/ui/**`); todas as cores e gradientes utilizam tokens de `src/web/styles/tokens.css` (`DS-GOV-001`).
- [x] Desktop (`1920×1080`) permanece visualmente inalterado (Sidebar e cabeçalho desktop intactos).
- [x] Testes de componente em `tests/components/ui/` validam `BrandMark` (`crop="fab"`), o botão central acessível (`aria-label="Nova ação rápida"`) e os estados ativo/inativo das abas mobile.
- [x] Os 4 portões do CI (`GOV-CI-001`) passam integralmente, incluindo E2E Playwright (`390×844` e `1920×1080`) com zero violações `axe-core` WCAG 2.1 AA.

---

## 6. Verificação e Fechamento

- **Branch:** `feat/cr-004-mobile-bottom-nav-brand-fab` (a partir de `main` `6c3147b`).
- **Commits executados (por papel e `write_scope`):**
  - `9544ada` — `docs(cr): registrar CR-004 aprovado para FAB central com BrandMark e abas mobile em negrito` (`AGT-GOV-002`)
  - `a04d9fa` — `feat(ui): implementar FAB central BrandMark B1 e abas mobile em negrito (CR-004)` (`AGT-UI-001`: `src/web/styles/tokens.css`, `src/web/components/ui/brand-mark.tsx`, `src/web/components/ui/app-shell.tsx`, `src/web/components/ui/index.ts`, `tests/components/ui/**`)
  - `5d6d725` — `test(e2e): cobrir FAB central BrandMark B1 e abas mobile em negrito (CR-004)` (`AGT-QA-001`: `tests/e2e/navigation-and-shell.spec.ts`)
- **Evidências dos 4 Portões do CI (`GOV-CI-001`):**
  - **Portão 1 (Docs):** `python3 scripts/validate-docs.py --strict-approved` — **OK** (29 documentos canônicos e 49 arquivos Markdown validados).
  - **Portão 2 (Tipagem & Lint):** `npm run typecheck` e `npm run lint` — **OK** (0 erros/avisos).
  - **Portão 3 (Testes):**
    - `npm run test:unit` — **OK** (18 arquivos / 80 testes).
    - `npm run test:components` — **OK** (21 arquivos / 98 testes, incluindo `brand-mark.test.tsx`, `app-shell.test.tsx`, `tokens-contract.test.ts` e zero cores hexadecimais em `src/web/components/ui/**`).
    - `npm run test:integration` (PostgreSQL 16 em container efêmero `postgres:16-alpine`) — **OK** (8 arquivos / 37 testes).
  - **Portão 4 (Build & E2E):**
    - `npm run build` — **OK** (bundles Worker SSR e Client gerados sem erros).
    - `npm run test:e2e` (`iphone-390` `390×844` e `desktop-1920` `1920×1080`) — **OK** (113 aprovados, 1 ignorado esperado), cobrindo o FAB central B1 (`52×52px`, elevado, anel gradiente, `BrandMark` `crop="fab"`, badge `+` `18×18px` centralizado sem corte de safe-area, abertura/fechamento do `QuickActionSheet`), abas inferiores mobile em negrito/contraste (`font-bold`/`font-extrabold`, `stroke-width` `2.3`/`2.5`, `≥ 44px`), folga inferior de `<main>`, zero regressão no Desktop `1920×1080` e **0 violações `axe-core` WCAG 2.1 AA**.
- **Parecer Independente (`AGT-QA-001`):** **Aprovado** (`0` defeitos bloqueantes, `0` menores).
- **Status final:** `verified` (2026-12-28). Pronto para `git push` manual e abertura de PR para `main`.
