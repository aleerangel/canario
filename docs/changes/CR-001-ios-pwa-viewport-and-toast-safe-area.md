---
doc_id: CR-001
title: Aproveitamento vertical no iPhone PWA e legibilidade de toasts sob safe-area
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

# Solicitação de Mudança `CR-001` — Aproveitamento Vertical no iPhone PWA e Legibilidade de Toasts sob Safe Area

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** iPhone em modo PWA instalado (`standalone`, largura `390px`, tela com barra de status translúcida / Dynamic Island e *Home Indicator*).
- **Sintomas observados em uso real (confirmados por evidências visuais em `/painel` e `/notificacoes`):**
  1. **Desperdício de área útil vertical no rodapé (Barra Inferior Mobile):** os 5 botões da barra inferior (`Painel`, `Extrato`, `+`, `Carteira`, `Planejar`) ficam visualmente elevados demais em relação à borda inferior da tela, criando uma faixa vazia excessiva abaixo dos rótulos e reduzindo o espaço útil de conteúdo.
  2. **Cabeçalho em duas linhas no topo:** o topo da tela consome uma linha inteira apenas para os botões globais à direita (`Vendas`, `Notificações`, `Configurações`, deixando o lado esquerdo vazio) e uma segunda linha logo abaixo para o seletor de mês (`< Dez 2026 >`) ou título da página, empurrando o conteúdo principal para baixo.
  3. **Toasts in-app ilegíveis no topo:** ao disparar notificações internas de feedback (ex.: *"Web Push ativado neste dispositivo"*), o toast aparece atrás da barra de status / efeito de desfoque superior do iOS PWA, ficando borrado, parcialmente coberto e com o botão de fechar (`×`) inacessível.
- **Comportamento esperado (conforme especificações aprovadas):**
  - `DS-TOK-007`: topo e barra inferior devem respeitar explicitamente `env(safe-area-inset-top)` e `env(safe-area-inset-bottom)` preservando alvos de toque confortáveis (`≥ 44×44px` ou área equivalente sem toque acidental).
  - `DS-COMP-008`: o Toast de feedback deve aparecer no topo da tela de forma nítida, não bloqueante e legível (`role="status"` / `role="alert"`).
  - `docs/design/prototypes/01-dashboard.html` (`:232-277`, `:563-582`, `:685-693`): no mobile `390px`, o seletor de mês e as ações globais convivem na **mesma linha única** (`.top-header`), o toast nasce abaixo da barra de status (`top: 56px` no protótipo de `48px` de status bar) e a barra inferior mantém proporção compacta.

---

## 2. Causa-Raiz Comprovada no Código

### 2.1 Toast ignorando `env(safe-area-inset-top)` com `viewport-fit=cover`
- **`index.html` (linhas 5–8 e 11–15):** declara `viewport-fit=cover` e `apple-mobile-web-app-status-bar-style="black-translucent"`. No iOS PWA *standalone*, isso faz o viewport iniciar em `y = 0` por baixo da barra de status / Dynamic Island (`safe-area-inset-top` ≈ `47px–59px`), onde o sistema aplica sobreposição/desfoque translúcido.
- **`src/web/components/ui/toast.tsx` (linha 65):**
  ```tsx
  'fixed top-4 inset-x-4 lg:left-auto lg:right-5 lg:w-[360px] z-50 overflow-hidden',
  ```
  O componente fixa `top-4` (`16px`) sem somar `var(--safe-area-top)` (`env(safe-area-inset-top, 0px)` definida em `src/web/styles/tokens.css:103`). Como `16px < 47px–59px`, todo toast no iPhone PWA renderiza dentro da faixa da barra de status nativa do iOS.

### 2.2 Barra inferior mobile com folga inferior somada ao `safe-area-inset-bottom` integral
- **`src/web/styles/tokens.css` (linhas 104 e 175–177):**
  ```css
  --safe-area-bottom: env(safe-area-inset-bottom, 0px);
  .safe-area-bottom-nav {
    padding-bottom: calc(0.5rem + var(--safe-area-bottom));
  }
  ```
- **`src/web/components/ui/app-shell.tsx` (linhas 289 e 297–300):**
  - O `<nav aria-label="Navegação inferior">` aplica `pt-2 safe-area-bottom-nav` (`8px` superiores + `8px + 34px = 42px` inferiores em iPhones com Face ID). Somados aos `48px` do FAB (`h-12`, linha 324), a barra atinge **`98px` de altura total** (contra `~80px` no protótipo `01-dashboard.html:567`), mantendo os 5 botões `42px` acima da borda física inferior mesmo que o *Home Indicator* ocupe apenas a faixa inferior de `~13px`.
  - Em paralelo, `<main>` aplica `pb-28` (`112px`, linha 289), ampliando a margem de segurança inferior.

### 2.3 Slot `headerLeft` não utilizado no `AppShell`, gerando cabeçalho duplo
- **`src/web/components/ui/app-shell.tsx` (linhas 28–29 e 234–287):** o `AppShell` já prevê o slot `headerLeft?: ReactNode` na mesma `<header>` dos botões globais (`Vendas`, `Notificações`, `Configurações`), com `pt-3 pb-2` e botões de `44px` (`min-h-11` / `h-11`), consumindo `~64px` verticais.
- **`src/web/routes/router.tsx` (linhas 310–379):** `AuthenticatedLayoutComponent` renderiza `<AppShell ...>` **sem preencher `headerLeft` nem `headerRight`**, deixando a metade esquerda do cabeçalho global vazia em todas as rotas.
- **`src/web/features/dashboard/dashboard-page.tsx` (linhas 472–503)** *(e padrão similar em `extract-page.tsx:507`, `cards-page.tsx:430`, `planning-page.tsx:508`, `commercial-layout.tsx:122`, `wrapped-page.tsx:418`, `settings-page.tsx:192`, `notifications-page.tsx`)*: cada página renderiza um segundo `<header>` dentro de `<main>` contendo o `<MonthPicker>` ou o `<h1>`, consumindo mais `~60px` verticais (`min-h-11` + `space-y-4`), totalizando **`~124px` de cabeçalhos empilhados** abaixo da barra de status no iPhone `390px`.
- **`src/web/components/ui/month-picker.tsx` (linhas 42, 52 e 63):** os botões de seta usam `min-w-11` (`44px × 2 = 88px`) + label `min-w-20` (`80px`), totalizando `~180px`; combinados aos 3 controles globais da direita (`Vendas` `~88px` + `Sino` `44px` + `Engrenagem` `44px` + gaps `16px` = `~192px`), a soma (`~372px`) excederia a largura útil de `358px` (`390px - 32px` de `px-4`), exigindo dimensionamento mobile proporcional ao protótipo `01-dashboard.html:269-273` para conviverem em 1 linha sem aperto ou quebra.

---

## 3. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 1 (Tático / Bug / Ajuste UI-UX)**. Não altera regras contábeis (`BR-001`–`013`), contratos de API (`CTR-001`) nem modelagem de banco (`DB-001`). Restaura aderência a `DS-TOK-007`, `DS-COMP-008` e `docs/design/prototypes/01-dashboard.html`. Não exige alteração em documentos normativos.
- **Papéis da Onda 3 envolvidos:**
  - `AGT-UI-001` (`design-system-engineer`): `src/web/styles/tokens.css`, `src/web/components/ui/toast.tsx`, `src/web/components/ui/app-shell.tsx`, `src/web/components/ui/month-picker.tsx`, `src/web/components/ui/batch-action-bar.tsx` (revisão de offset inferior) e `tests/components/ui/**`.
  - `AGT-FE-001` (`frontend-pwa-engineer`): `src/web/routes/router.tsx`, `src/web/features/dashboard/dashboard-page.tsx` e demais telas autenticadas que projetam título/`MonthPicker` no cabeçalho global + `tests/components/features/**`.
  - `AGT-QA-001` (`qa-and-ui-auditor`): `tests/e2e/**` (regressão mobile `390×844` com simulação de `safe-area-inset-top`/`bottom`, ausência de overflow horizontal, legibilidade do Toast, desktop `1920×1080` e `axe-core`).
- **Módulos / Telas / Specs afetados:**
  - **Mobile (`390px`, iOS PWA):** todas as rotas autenticadas sob `AppShell` ganham área vertical útil no topo e no rodapé; toasts em qualquer tela passam a aparecer abaixo da barra de status.
  - **Desktop (`≥ 1024px`):** sidebar fixa `232px` e posicionamento do toast no canto superior direito (`lg:top-5 lg:right-5`) permanecem preservados; páginas que projetam `headerLeft` alinham seu seletor/título na mesma linha do sino global sem regressão visual.
  - **Offline / A11y:** banner offline (`OfflineStatusBanner`) continua no topo do `<main>` sem sobreposição; ordem de foco via teclado, `aria-live`, contraste WCAG 2.1 AA e área clicável útil (`DS-TOK-007` / `DS-COMP-003`) devem ser preservados.
- **Riscos de regressão:**
  1. **Overflow horizontal em `390px`:** ao unir `MonthPicker` (esquerda) e `[Vendas] [Sino] [Engrenagem]` (direita) na mesma linha quando `commercialEnabled=true`, larguras excessivas podem causar quebra de linha ou rolagem horizontal.
  2. **Toque acidental no *Home Indicator* do iOS:** descer demais a barra inferior sem manter margem segura sobre o gesto de troca de app (`~16px–20px` mínimos quando `safe-area-inset-bottom > 0`).
  3. **Sobreposição com `BatchActionBar`:** `src/web/components/ui/batch-action-bar.tsx:55` posiciona-se em `bottom-[calc(5.25rem+var(--safe-area-bottom))]`; ao reduzir a altura da barra inferior, ajustar de forma coordenada para manter distância visual equilibrada sem colisão.
  4. **Pílula `Retrospectiva` em meses anteriores fechados (`/painel`):** ao mover o `MonthPicker` para a linha única do cabeçalho, garantir que a pílula `Retrospectiva` (`dashboard-page.tsx:481-502`) não estoure a largura de `390px` (ex.: renderizada como faixa compacta discreta logo abaixo no mobile ou integrada no desktop).
  5. **Testes existentes de UI/E2E:** `tests/components/ui/app-shell.test.tsx`, `tests/components/ui/overlays-and-controls.test.tsx` e `tests/e2e/navigation-and-shell.spec.ts` devem continuar passando e ganhar cobertura específica para as novas garantias.

---

## 4. Proposta de Solução

### 4.1 Posicionamento seguro do `Toast` abaixo da barra de status iOS (`AGT-UI-001`)
- Em `src/web/styles/tokens.css`, adicionar utilitário semântico:
  ```css
  .safe-area-toast-top {
    top: calc(var(--safe-area-top) + 0.75rem);
  }
  ```
- Em `src/web/components/ui/toast.tsx:65`, substituir `top-4` por `safe-area-toast-top lg:top-5` (mantendo `inset-x-4 lg:left-auto lg:right-5 lg:w-[360px] z-50`).
- Manter `apple-mobile-web-app-status-bar-style="black-translucent"` em `index.html:14` para preservar o topo escuro contínuo *edge-to-edge*, já que o `Toast` passará a respeitar `env(safe-area-inset-top)` assim como o `AppShell`.

### 4.2 Barra inferior mobile mais baixa e compacta (`AGT-UI-001`)
- Em `src/web/styles/tokens.css:175-177`, substituir a soma integral `calc(0.5rem + var(--safe-area-bottom))` por uma curva mais rente à base que ainda protege o *Home Indicator* em iPhones com Face ID (`34px → ~20px`) e mantém folga mínima (`8px`) em dispositivos sem notch:
  ```css
  .safe-area-bottom-nav {
    padding-bottom: max(0.5rem, calc(var(--safe-area-bottom) - 0.875rem));
  }
  ```
- Em `src/web/components/ui/app-shell.tsx:299` e `289`:
  - Ajustar `pt-2` para `pt-1.5` na barra inferior (reduzindo a altura total no iPhone com Face ID de `98px` para `~74px`, ganhando `~24px` de área útil vertical e descendo visualmente os 5 botões mantendo os alvos de `44px` intactos).
  - Ajustar `<main>` de `pb-28` (`112px`) para `pb-24` (`96px`) e revisar o offset mobile de `BatchActionBar` (`src/web/components/ui/batch-action-bar.tsx:55`) de `5.25rem` para `4.5rem` (acompanhando a redução da barra inferior sem sobreposição).

### 4.3 Cabeçalho unificado em linha única via slot `headerLeft` (`AGT-UI-001` + `AGT-FE-001`)
- **Mecanismo de projeção de cabeçalho (sem duplicar estado no router):** expor em `AppShell` um container/portal (ou contexto `AppShellHeaderProvider` + `<AppShellHeaderLeft>` em `src/web/components/ui/app-shell.tsx`) para que a rota ativa projete seu controle principal esquerdo diretamente dentro do `<header>` global do `AppShell` (mesma linha de `[Vendas] [Sino] [Engrenagem]`), eliminando a segunda linha vazia no topo.
- **Compactação proporcional em `390px` (fiel a `docs/design/prototypes/01-dashboard.html:269-273` e `DS-COMP-003`):**
  - No `AppShell` (`app-shell.tsx:234-287`): reduzir padding do `<header>` mobile para `px-4 pt-2 pb-1.5` e ajustar a largura visual dos controles direitos em mobile (`Vendas` com `px-2.5 h-9` / `Sino` e `Engrenagem` `h-9 w-9` com área clicável confortável ou `h-10 w-10`, `gap-1.5`, totalizando `~164px–174px`).
  - No `MonthPicker` (`month-picker.tsx:32-69`): oferecer modo compacto em mobile (`h-9` visual com setas `w-8 h-8` e label `min-w-[68px] text-[13px]` em `< lg`, expandindo no desktop; largura total `~138px`), garantindo soma `138px + 174px + 8px = 320px ≤ 358px` úteis em `390px` (com `38px` de folga sem quebra ou overflow horizontal).
- **Adoção nas telas (`AGT-FE-001`):**
  - `/painel` (`dashboard-page.tsx`): projetar `<MonthPicker>` no `headerLeft` do `AppShell` (e manter `<h1 className="sr-only">Painel</h1>`; quando `isClosedPastMonth`, exibir a pílula `Retrospectiva` no `headerRight` no desktop e em faixa compacta ou inline sem estourar `390px` no mobile).
  - Demais páginas autenticadas (`/extrato`, `/carteira`, `/carteira/cartoes`, `/planejar`, `/comercial/*`, `/notificacoes`, `/configuracoes`, `/retrospectiva`): projetar o `<h1>` curto da tela no `headerLeft` do `AppShell`, recuperando `~48px–60px` verticais em todo o app e mantendo consistência visual entre telas (`DS-PRIN-001` Princípio 3).

---

## 5. Critérios Objetivos de Aceitação

- [x] **Toast legível em iOS PWA (`390×844`):** com `--safe-area-top` simulado em `59px`, o `Toast` renderiza com `boundingBox.y >= 67px` (totalmente abaixo da barra de status/blur do iOS), com texto e botão `Fechar aviso` 100% visíveis e clicáveis.
- [x] **Cabeçalho em linha única no `/painel` em `390×844`:** com modo comercial ativo (`Vendas`, `Notificações`, `Configurações` visíveis), o `MonthPicker` e os botões globais ocupam a mesma linha horizontal (mesmo centro vertical com tolerância `≤ 4px`), sem quebra de linha e com `document.documentElement.scrollWidth <= 390`.
- [x] **Consistência nas demais telas em `390×844`:** `/extrato`, `/carteira`, `/planejar`, `/notificacoes` e `/configuracoes` não exibem linha vazia de cabeçalho global acima do título, ganhando área útil vertical sem overflow horizontal.
- [x] **Barra inferior mais baixa sem colisão:** com `--safe-area-bottom` simulado em `34px`, a barra inferior mobile tem altura total `≤ 80px`, mantendo os 5 botões acessíveis e `BatchActionBar` posicionada acima da barra inferior sem sobreposição.
- [x] **Preservação do Desktop (`1920×1080`):** sidebar `232px`, alinhamento de cabeçalho e toast no canto superior direito (`right: 20px`) permanecem sem regressão visual.
- [x] **Testes de regressão e CI verde:** novos testes de componente (`tests/components/ui/`) e E2E (`tests/e2e/`) cobrindo os cenários acima + os 4 portões do CI (`GOV-CI-001`) verdes com zero violações `axe-core` WCAG 2.1 AA.

---

## 6. Verificação e Fechamento

- **Branch:** `fix/cr-001-ios-pwa-viewport-and-toast-safe-area`
- **Data de verificação:** `2026-12-28`
- **Parecer Independente (`AGT-QA-001`):** **`Aprovado`** (após 1 ciclo automático de correção que sanou cascata Tailwind v4 em `@utility safe-area-toast-top`, `role="status"` no skeleton de `/notificacoes` e preservação de alvos `44×44px` no `MonthPicker`).
- **Commits auditados na branch:**
  - `c439686` — `docs(cr): registrar CR-001 aprovado para viewport iOS PWA e toast safe-area`
  - `c140e9c` — `fix(ui): ajustar safe-area de toasts, barra inferior e projeção de cabeçalho do AppShell (CR-001)` (`AGT-UI-001`)
  - `645c119` — `fix(web): unifica cabeçalho global nas páginas autenticadas (CR-001)` (`AGT-FE-001`)
  - `4be9849` — `fix(ui): usar @utility em safe-area-toast-top e restaurar alvos 44px no MonthPicker (CR-001)` (`AGT-UI-001` — Ciclo 1)
  - `24b8a43` — `fix(web): adiciona role status em skeletons de carregamento de notificações e retrospectiva (CR-001)` (`AGT-FE-001` — Ciclo 1)
  - `3613409` — `test(e2e): adiciona regressão iOS PWA safe-area, cabeçalho único e toast (CR-001)` (`AGT-QA-001`)
- **Evidências dos 4 Portões do CI (`GOV-CI-001`):**
  1. **Integridade Documental:** `python3 scripts/validate-docs.py --strict-approved` — **PASSOU** (`29` documentos canônicos e `46` arquivos Markdown validados).
  2. **Tipagem e Lint:** `npm run typecheck` e `npm run lint` — **PASSOU** (`0` erros).
  3. **Testes Unitários, Componentes e Integração:** `npm run test:unit` (`18` arquivos / `80/80`), `npm run test:components` (`20` arquivos / `93/93`) e `npm run test:integration` com PostgreSQL 16 (`8` arquivos / `37/37`) — **PASSOU**.
  4. **Build e E2E Playwright (`iphone-390` + `desktop-1920`):** `npm run build` e `npm run test:e2e` — **PASSOU** (`107 passed`, `1 skipped` mobile-only no projeto desktop, `0 failed`, `0` violações `axe-core` WCAG 2.1 AA), com cobertura dedicada em `tests/e2e/cr001-ios-pwa-viewport-and-toast.spec.ts`.
