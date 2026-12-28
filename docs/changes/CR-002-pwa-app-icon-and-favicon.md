---
doc_id: CR-002
title: Ícone do PWA, apple-touch-icon, manifest icons e favicon alinhados à identidade visual
status: verified
normative: false
owner_scope: change-management
change_level: 1
depends_on:
  - GOV-006
  - DS-001
  - ADR-005
  - ADR-006
last_updated: 2026-12-28
---

# Solicitação de Mudança `CR-002` — Ícone do PWA, `apple-touch-icon`, `manifest` e `favicon`

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** iOS Safari PWA (Tela de Início / *Adicionar à Tela de Início*), Android/Desktop PWA (instalação e barra de tarefas), abas de navegadores Desktop/Mobile (`favicon`) e notificações Web Push (`public/sw.js`).
- **Sintoma observado:**
  1. Ao instalar o Canário na Tela de Início do iPhone, o iOS não encontra um `apple-touch-icon` dedicado e realiza *fallback* capturando uma miniatura/screenshot genérica da página, resultando em um ícone sem identidade visual e pouco legível.
  2. O manifesto web (`/manifest.webmanifest`) não declara o array `icons`, impedindo o uso de ícones nativos (`192×192`, `512×512` e `maskable`) em Android e Desktop e degradando os critérios de instalabilidade PWA.
  3. Abas de navegador exibem ícone genérico de página em branco por ausência de `favicon`, e requisições automáticas a `/favicon.ico` recebem resposta HTML da SPA (`index.html`) devido ao `not_found_handling: "single-page-application"` configurado no Cloudflare Workers Assets.
  4. Notificações Web Push exibem ícone padrão do navegador por não declararem `icon` na chamada `showNotification`.
- **Comportamento esperado:**
  - Ícone próprio, nítido e coerente com a identidade visual *dark-first* aprovada em [`DS-001`](../design/01-visual-identity-and-tokens.md) (*Obsidiana, Cobalto de Ação & Esmeralda de Dados* — `DS-TOK-001` a `DS-TOK-006`) em todas as superfícies: iOS Home Screen (`180×180` opaco), Android/Desktop PWA (`192×192`, `512×512` e `512×512 maskable`), abas do navegador (`favicon.svg` + `favicon.ico` / `32×32`) e notificações Web Push.

---

## 2. Causa-Raiz Comprovada no Código

### 2.1 Ausência de tags de ícone em `index.html`
- **`index.html` (linhas 1–30):** configura corretamente `theme-color="#090A0D"`, `apple-mobile-web-app-capable="yes"`, `apple-mobile-web-app-status-bar-style="black-translucent"`, `apple-mobile-web-app-title="Canário"` e `<link rel="manifest" href="/manifest.webmanifest" />`, porém **não declara nenhuma tag `<link rel="apple-touch-icon">`, `<link rel="icon">` ou `<link rel="shortcut icon">`**.

### 2.2 Ausência do campo `icons` em `public/manifest.webmanifest`
- **`public/manifest.webmanifest` (linhas 1–12):**
  ```json
  {
    "name": "Canário",
    "short_name": "Canário",
    "description": "Clareza diária do seu caixa, caixinhas e cartões.",
    "lang": "pt-BR",
    "start_url": "/painel",
    "scope": "/",
    "display": "standalone",
    "orientation": "portrait",
    "theme_color": "#090A0D",
    "background_color": "#090A0D"
  }
  ```
  O manifesto não contém a propriedade `"icons"` com entradas `192×192`, `512×512` (`purpose: "any"`) e `512×512` (`purpose: "maskable"`).

### 2.3 Ausência total de assets de ícone em `public/` e fallback SPA em `/favicon.ico`
- **Diretório `public/`:** contém apenas `public/manifest.webmanifest` e `public/sw.js`. Não existem arquivos de ícone (`favicon.svg`, `favicon.ico`, `apple-touch-icon.png` ou `public/icons/*`).
- **`wrangler.jsonc` (linhas 7–12):** configura `"not_found_handling": "single-page-application"`. Como `/favicon.ico` não existe em `public/` (nem em `dist/client/`), qualquer requisição automática do navegador para `/favicon.ico` retorna `200 OK` com o HTML da SPA em vez de uma imagem `image/x-icon`.

### 2.4 Notificações Web Push sem ícone em `public/sw.js`
- **`public/sw.js` (linhas 148–154):** `self.registration.showNotification(payload.title, { body, tag, data })` não define `icon` (nem `badge`).
- **`public/sw.js` (linhas 8–10 e 36–47):** `isStaticAssetRequest` já reconhece `.svg`, `.png` e `.ico` para cache estático (*stale-while-revalidate*), mas `SHELL_URLS` lista apenas `['/', '/manifest.webmanifest']`.

### 2.5 Referência da marca atual na UI (alinhamento com `DS-001`)
- **`src/web/styles/tokens.css` (linhas 97–101 e 162–164):** define `--brand-mark-gradient: linear-gradient(135deg, var(--color-accent-interactive), var(--color-semantic-positive))` (`#4C8DFF → #34D399`).
- **`src/web/components/ui/app-shell.tsx` (linhas 175–180)** e **`src/web/features/auth/login-page.tsx` (linhas 112–117):** renderizam o emblema da marca como um quadrado arredondado com `.brand-mark-gradient` e o monograma `"C"` em `text-surface-canvas` (`#090A0D`).
- **`tests/e2e/slice6-offline-wrapped-push.spec.ts` (linhas 453–481):** valida `/sw.js` e `/manifest.webmanifest`, mas ainda não verifica a presença de `icons` no manifesto nem o carregamento HTTP `200` com `Content-Type` de imagem dos ícones e links em `index.html`.

---

## 3. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 1 (Tático / Ajuste UI-UX & PWA)**. Não altera regras de negócio (`BR-001`–`013`), contratos de API (`CTR-001`), modelagem de banco (`DB-001`) nem tokens normativos (`DS-001`). Não exige atualização de documentos normativos.
- **Papéis da Onda 3 envolvidos (após aprovação da Opção C):**
  - `AGT-UI-001` (`design-system-engineer`): adicionar componente vetorial `BrandMark` em `src/web/components/ui/icons.tsx` (ou `src/web/components/ui/brand-mark.tsx`, reexportado pelo barrel `src/web/components/ui/index.ts`) reproduzindo fielmente a silhueta minimalista de canário aprovada na Opção C e atualizar o emblema da sidebar em `src/web/components/ui/app-shell.tsx` (linhas 175–180) + cobertura em `tests/components/ui/`.
  - `AGT-FE-001` (`frontend-pwa-engineer`): criação dos assets estáticos em `public/` (`favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/icon-maskable-512.png`), atualização de `index.html`, `public/manifest.webmanifest`, `public/sw.js` e substituição do badge `"C"` em `src/web/features/auth/login-page.tsx` (linhas 112–117) pelo `BrandMark` *(nota de governança: `index.html` e `public/**` ficam explicitamente autorizados no escopo deste CR aprovado)*.
  - `AGT-QA-001` (`qa-and-ui-auditor`): ampliação da suíte E2E (`tests/e2e/slice6-offline-wrapped-push.spec.ts`) validando tags `<link>` em `index.html`, array `icons` em `/manifest.webmanifest`, status HTTP `200` + `Content-Type` de imagem para cada asset, `icon` em `/sw.js` e regressão visual/build.
- **Impacto técnico por plataforma:**
  - **iOS PWA (`apple-touch-icon`):** o Safari exige PNG **100% opaco (sem transparência)** em `180×180`, sem cantos arredondados pré-recortados (o iOS aplica sua própria máscara *squircle* — transparência nos cantos gera artefatos pretos ou bordas indesejadas). O elemento gráfico central deve respeitar margem interna segura (~12%–15% por lado).
  - **Android / Desktop PWA (`manifest.webmanifest`):** fornecer `192×192` e `512×512` com `purpose: "any"` + versão dedicada `512×512` com `purpose: "maskable"` (nunca combinar `"any maskable"` no mesmo arquivo sem respeitar a *safe zone*, pois o Android recorta até um círculo central de `80%` de diâmetro / raio `40%`, o que cortaria elementos próximos às bordas).
  - **Favicon (Abas Desktop/Mobile):** `favicon.svg` (vetorial nítido em telas HiDPI/Retina e suportando tema escuro) + `favicon.ico` (contendo `32×32` e `16×16` para compatibilidade universal e eliminação do fallback SPA HTML em `/favicon.ico`).
  - **Web Push & Service Worker (`public/sw.js`):** adicionar `icon: '/icons/icon-192.png'` em `showNotification`; manter assets leves (`< 30 KB` no total) para não impactar orçamento de rede/LCP (`NFR-PERF-001`).
  - **Offline / A11y:** nenhum impacto negativo em acessibilidade ou offline; assets estáticos `.png`/`.svg`/`.ico` são automaticamente cacheados por `STATIC_CACHE` em `public/sw.js:36-47`.
- **Riscos de regressão e pontos de atenção:**
  1. **Cache agressivo do ícone no iOS:** iPhones que já instalaram o atalho antes deste CR mantêm o ícone antigo em cache do SpringBoard até o usuário remover e readicionar o app à Tela de Início (comportamento nativo do iOS, não bug do código).
  2. **Recorte em ícones `maskable` no Android:** se o símbolo ocupar > 72%–80% da largura no arquivo `maskable`, bordas do símbolo podem ser cortadas em launchers circulares.
  3. **Fundo transparente no `apple-touch-icon.png`:** causaria renderização incorreta no iOS; o PNG precisa ser gerado com fundo opaco sólido (`#090A0D` ou gradiente *full-bleed*).
  4. **Regressão de build/assets no Cloudflare Workers (`vite build`):** garantir que `public/` seja copiado integralmente para `dist/client/` e servido com `Content-Type` correto (`image/png`, `image/svg+xml`, `image/x-icon`) sem cair no fallback SPA.

---

## 4. Proposta de Solução Aprovada (Opção C)

> **Decisão humana registrada (2026-12-28):** **Opção C aprovada** após validação visual em protótipo interativo (`iOS Home Screen 180×180`, `Android Maskable 512×512`, `Favicon 16×16/32×32` e `Web Push 192×192`).

### Direção Visual Aprovada — Opção C (Silhueta Minimalista de Canário sobre Obsidiana)

- **Paleta estrita (`DS-001`):**
  - Fundo base opaco: `#090A0D` (`surface.canvas`), com iluminação radial atmosférica sutil (`#34D399` a `20%` no quadrante superior esquerdo e `#4C8DFF` a `16%` no quadrante inferior direito);
  - Silhueta geométrica de canário voltada para cima/direita: gradiente linear diagonal `#4C8DFF` (`accent.interactive`) → `#34D399` (`semantic.positive`);
  - Asa interna translúcida: gradiente `#FAFAFC` (`30%`) → `#34D399` (`5%`);
  - Olho limpo: `#090A0D` (`surface.canvas`).
- **Geometria canônica aprovada (`viewBox="0 0 512 512"`):**
  - Corpo/bico: `M 124 338 C 156 266, 202 214, 266 184 C 286 154, 316 142, 344 150 C 358 154, 368 164, 374 174 L 402 180 L 378 198 C 374 268, 326 336, 244 358 C 198 370, 152 362, 124 338 Z`
  - Asa interna: `M 192 316 C 220 264, 262 232, 318 220 C 302 272, 260 310, 192 316 Z`
  - Olho: `<circle cx="342" cy="180" r="10" fill="#090A0D" />`
  - Variante **`maskable` (`icon-maskable-512.png`)**: aplica escala `0.78` centralizada (`translate(56.32, 56.32) scale(0.78)`) sobre o fundo `#090A0D` *full-bleed*, garantindo 100% da silhueta dentro da *safe zone* circular de `80%`.
- **Unificação in-app (consistência `DS-PRIN-001`):** substituir o monograma `"C"` na sidebar desktop (`src/web/components/ui/app-shell.tsx:175-180`) e na tela de login (`src/web/features/auth/login-page.tsx:112-117`) pelo componente vetorial `BrandMark` usando o mesmo símbolo do Canário.

*(Opções A e B — monograma `"C"` sobre Obsidiana e gradiente full-bleed com `"C"` — foram avaliadas no protótipo interativo e descartadas em favor da Opção C).*

### Arquitetura Técnica de Entrega

1. **Fonte vetorial única + geração determinística dos PNGs/ICO:**
   - Criar `public/favicon.svg` com o vetor canônico da Opção C e gerar os assets rasterizados opacos (sem canal alfa nos PNGs de app):
     - `public/apple-touch-icon.png` (`180×180`, PNG opaco *full-bleed*, sem cantos arredondados pré-cortados)
     - `public/icons/icon-192.png` (`192×192`, PNG opaco, `purpose: "any"`)
     - `public/icons/icon-512.png` (`512×512`, PNG opaco, `purpose: "any"`)
     - `public/icons/icon-maskable-512.png` (`512×512`, PNG opaco, `purpose: "maskable"`, silhueta com escala `0.78` dentro da *safe zone* central)
     - `public/favicon.ico` (multi-resolução `16×16` + `32×32` para compatibilidade legada e resposta válida em `/favicon.ico`)
2. **Atualização de `index.html`:**
   - Adicionar no `<head>`:
     - `<link rel="icon" href="/favicon.ico" sizes="32x32" />`
     - `<link rel="icon" href="/favicon.svg" type="image/svg+xml" />`
     - `<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />`
3. **Atualização de `public/manifest.webmanifest`:**
   - Adicionar array `"icons"` referenciando `/icons/icon-192.png` (`any`), `/icons/icon-512.png` (`any`) e `/icons/icon-maskable-512.png` (`maskable`).
4. **Atualização de `public/sw.js`:**
   - Incluir `icon: '/icons/icon-192.png'` na chamada `self.registration.showNotification(...)`.
5. **Unificação do emblema in-app:**
   - Criar `BrandMark` em `src/web/components/ui/` e utilizá-lo em `src/web/components/ui/app-shell.tsx` e `src/web/features/auth/login-page.tsx`.

---

## 5. Critérios Objetivos de Aceitação

- [x] **Assets gerados e alinhados a `DS-001` (Opção C):** existem em `public/` os arquivos `favicon.svg`, `favicon.ico`, `apple-touch-icon.png` (`180×180` opaco sem transparência), `icons/icon-192.png` (`192×192`), `icons/icon-512.png` (`512×512`) e `icons/icon-maskable-512.png` (`512×512` com silhueta em escala `0.78` respeitando a *safe zone* `≤ 80%`), fiéis à silhueta minimalista de canário e à paleta aprovada em `DS-001`.
- [x] **Emblema in-app unificado:** `BrandMark` em `src/web/components/ui/` substitui o monograma `"C"` em `app-shell.tsx` (sidebar desktop) e `login-page.tsx`, mantendo `aria-hidden="true"` e acessibilidade WCAG 2.1 AA intacta.
- [x] **HTML (`index.html`) completo:** declara `<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">`, `<link rel="icon" href="/favicon.svg" type="image/svg+xml">` e `<link rel="icon" href="/favicon.ico" sizes="32x32">`.
- [x] **Manifesto PWA válido (`/manifest.webmanifest`):** contém array `"icons"` com `192×192` (`purpose: "any"`), `512×512` (`purpose: "any"`) e `512×512` (`purpose: "maskable"`), todos resolvendo com HTTP `200` e `Content-Type: image/png`.
- [x] **Servimento correto em build de produção (`vite build`):** `/favicon.ico`, `/favicon.svg`, `/apple-touch-icon.png` e `/icons/*.png` são copiados para `dist/client/` e servidos com status `200` e `Content-Type` de imagem (sem fallback SPA HTML).
- [x] **Web Push (`public/sw.js`):** `showNotification` inclui `icon: '/icons/icon-192.png'`.
- [x] **Teste automatizado de regressão:** `tests/e2e/slice6-offline-wrapped-push.spec.ts` verifica as tags de ícone no HTML, o array `icons` em `/manifest.webmanifest` e o status HTTP `200` + `Content-Type` de imagem de todos os assets de ícone.
- [x] **Qualidade e CI:** todos os 4 portões do CI (`GOV-CI-001`) verdes (`validate-docs.py --strict-approved`, `tsc --noEmit`, `eslint`, unit/components, integration e `build-and-e2e`), sem violações `axe-core`.

---

## 6. Verificação e Fechamento

- **Branch de entrega:** `feat/cr-002-pwa-app-icon-and-favicon`
- **Data de verificação:** `2026-12-28`
- **Parecer independente (`AGT-QA-001`):** **Aprovado**
- **Commits na branch:**
  - `ff0ca87` — `docs(cr): registrar CR-002 aprovado para ícone do PWA, apple-touch-icon, manifest e favicon`
  - `b16459e` — `feat(ui): adicionar BrandMark vetorial do canário e atualizar AppShell (CR-002)` (`AGT-UI-001`)
  - `691af2e` — `feat(pwa): adicionar ícones PWA/favicon do canário e atualizar tela de login (CR-002)` (`AGT-FE-001`)
  - `6d4fbfc` — `test(e2e): adicionar regressão de ícones PWA, favicon e BrandMark (CR-002)` (`AGT-QA-001`)
- **Evidências dos 4 Portões do CI (`GOV-CI-001`):**
  1. **Portão 1 — Documentação:** `python3 scripts/validate-docs.py --strict-approved` — **PASSOU** (29 documentos canônicos validados).
  2. **Portão 2 — Qualidade Estática & Testes Rápidos:** `npm run typecheck` (0 erros), `npm run lint` (0 erros / 0 warnings), `npm run test:unit` (**80/80**), `npm run test:components` (**93/93**, incluindo `brand-mark.test.tsx`, `app-shell.test.tsx` e `login-page.test.tsx`).
  3. **Portão 3 — Integração PostgreSQL 16:** `npm run test:integration` — **37/37** passando em PostgreSQL 16 real.
  4. **Portão 4 — Build & E2E Playwright (`iphone-390` + `desktop-1920`):** `npm run build` com todos os 6 assets copiados para `dist/client/` e `npm run test:e2e` — **102/102** passando, 0 violações críticas/sérias `axe-core` WCAG 2.1 AA.
- **Evidências dos assets gerados:** `favicon.svg` (`1.550 B`), `favicon.ico` (`1.784 B`, `16×16` + `32×32`), `apple-touch-icon.png` (`10.159 B`, `180×180` RGB opaco), `icons/icon-192.png` (`11.179 B`, `192×192` RGB opaco), `icons/icon-512.png` (`44.511 B`, `512×512` RGB opaco) e `icons/icon-maskable-512.png` (`38.123 B`, `512×512` RGB opaco, escala `0.78` centralizada na *safe zone* de `80%`).
