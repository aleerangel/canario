---
doc_id: CR-021
title: Ícone arredondado (squircle) para o PWA instalado no Linux/Desktop sem regressão em iOS e Android maskable
status: verified
normative: false
owner_scope: change-management
change_level: 1
depends_on:
  - GOV-006
  - DS-001
  - ADR-005
  - ADR-006
  - CR-002
last_updated: 2026-12-30
---

# Solicitação de Mudança `CR-021` — Ícone Arredondado (*Squircle*) para PWA Linux/Desktop

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** PWA instalado no Linux/Desktop via navegador Chromium/Chrome/Edge/Brave (dock do GNOME/KDE, menu de aplicativos, alternador de janelas e notificações Web Push). Superfícies protegidas contra regressão: iOS Safari PWA (`apple-touch-icon.png`) e Android Adaptive Icon (`icon-maskable-512.png`).
- **Sintoma observado:** Ao instalar o Canário como PWA no Linux/Desktop, o ícone exibido no dock aparece como um **quadrado rígido com cantos vivos de 90°** (fundo `#090A0D` ocupando 100% do retângulo), destoando visualmente dos demais aplicativos do dock que utilizam contornos arredondados (*squircle*).
- **Comportamento esperado:**
  - **Linux / Desktop PWA (`purpose: "any"` — `icon-192.png` e `icon-512.png`):** exibir o emblema do Canário com **bordas arredondadas estilo *squircle*** e cantos externos transparentes (PNG `RGBA`), com definição visual nítida mesmo sobre docks escuros, preservando a identidade visual *dark-first* de [`DS-001`](../design/01-visual-identity-and-tokens.md) e a geometria canônica aprovada em [`CR-002`](./CR-002-pwa-app-icon-and-favicon.md).
  - **iOS Safari PWA (`apple-touch-icon.png`):** permanecer **100% opaco *full-bleed* (`RGB`, sem canal alfa)** em `180×180`, pois o iOS aplica sua própria máscara *squircle* nativa.
  - **Android Adaptive (`icon-maskable-512.png`):** permanecer **100% opaco *full-bleed* (`RGB`, sem canal alfa)** em `512×512` com a silhueta em escala `0.78` dentro da *safe zone* circular de `80%`, pois o Android aplica sua própria máscara dinâmica.

---

## 2. Causa-Raiz Comprovada no Código e nos Assets

### 2.1 Assets `purpose: "any"` gerados como PNGs RGB opacos sem canal alfa
A inspeção binária do cabeçalho IHDR dos arquivos atualmente versionados em `public/` (introduzidos no commit `691af2e` do `CR-002`) comprova que **todos** os PNGs de ícone foram rasterizados como `RGB` opaco (`color_type=2`, sem transparência):

| Arquivo | Dimensões | `color_type` (IHDR) | Chunk `tRNS` | Tamanho | Papel / Superfície |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `public/icons/icon-192.png` | `192×192` | `2` (`RGB` opaco) | `False` | `11.179 B` | `manifest` (`purpose: "any"`) e Web Push (`sw.js:151`) |
| `public/icons/icon-512.png` | `512×512` | `2` (`RGB` opaco) | `False` | `44.511 B` | `manifest` (`purpose: "any"`) — **usado pelo Linux/Desktop dock** |
| `public/apple-touch-icon.png` | `180×180` | `2` (`RGB` opaco) | `False` | `10.159 B` | iOS Home Screen (**correto — deve permanecer opaco**) |
| `public/icons/icon-maskable-512.png` | `512×512` | `2` (`RGB` opaco) | `False` | `38.123 B` | Android `maskable` (**correto — deve permanecer opaco**) |

Diferentemente do iOS (que recorta `apple-touch-icon.png` automaticamente em *squircle*) e do Android (que consome `purpose: "maskable"` com recorte adaptativo), os navegadores Chromium/Chrome/Edge/Brave no **Linux/Desktop** utilizam os ícones com `purpose: "any"` do manifesto (`icon-192.png` e `icon-512.png`) e **não aplicam máscara de arredondamento** ao gerar o atalho `.desktop` e o ícone do dock. Como ambos os arquivos preenchem 100% do canvas quadrado com `#090A0D` opaco, o dock renderiza um quadrado com cantos vivos.

### 2.2 Vetor `public/favicon.svg` e `public/favicon.ico` também sem contorno arredondado
- **`public/favicon.svg` (linhas 20–22):** renderiza três `<rect width="512" height="512">` sem `rx` nem `<clipPath>` arredondado.
- **`public/favicon.ico` (`1.784 B`):** contém 2 PNGs embarcados (`16×16` e `32×32`, `32 bpp`) derivados do mesmo fundo quadrado.

### 2.3 Referências no Manifesto, HTML, Service Worker e Testes
- **`public/manifest.webmanifest` (linhas 12–31):** declara corretamente a separação entre `purpose: "any"` (`/icons/icon-192.png`, `/icons/icon-512.png`) e `purpose: "maskable"` (`/icons/icon-maskable-512.png`). Essa separação já existente permite arredondar os ícones `any` sem qualquer impacto no `maskable`.
- **`index.html` (linhas 18–21):** declara `<link rel="icon" href="/favicon.ico" sizes="32x32" />`, `<link rel="icon" href="/favicon.svg" type="image/svg+xml" />`, `<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />` e `<link rel="manifest" href="/manifest.webmanifest" />`.
- **`public/sw.js` (linhas 8–10, 36–47, 89–111 e 151):**
  - Define `SHELL_CACHE = 'canario-app-shell-v1'` e `STATIC_CACHE = 'canario-static-v1'`.
  - `isStaticAssetRequest` (linhas 36–47) intercepta `.png`, `.svg`, `.ico` e `/manifest.webmanifest` usando estratégia **Stale-While-Revalidate** (`STATIC_CACHE`, linhas 89–111).
  - `showNotification` (linha 151) referencia `icon: '/icons/icon-192.png'`.
- **`tests/e2e/slice6-offline-wrapped-push.spec.ts` (linhas 454–565):** valida os paths exatos `/icons/icon-192.png`, `/icons/icon-512.png`, `/icons/icon-maskable-512.png`, `/apple-touch-icon.png`, `/favicon.svg` (incluindo presença de `M 124 338`) e `/favicon.ico`, além da assinatura mágica PNG (`89 50 4E 47`), mas **não valida** transparência nos cantos dos ícones `any` nem opacidade estrita (`color_type=2`) nos ícones iOS/`maskable`.
- **Ausência de script gerador versionado:** conforme `scripts/`, `package.json` e commit `691af2e`, os assets foram gerados fora de um script versionado; os PNGs são servidos diretamente de `public/` para `dist/client/` via `vite build` e `wrangler.jsonc` (`assets.directory: "dist/client"`).

---

## 3. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 1 (Tático / Ajuste Visual & PWA)**. Não altera regras de negócio (`BR-001`–`013`), contratos de API (`CTR-001`), modelagem de banco (`DB-001`) nem tokens normativos (`DS-001`). Não exige alteração de documentos normativos nem de `src/web/components/ui/brand-mark.tsx`.
- **Papéis da Onda 3 envolvidos:**
  - `AGT-FE-001` (`frontend-pwa-engineer`): regenerar `public/icons/icon-192.png` e `public/icons/icon-512.png` em PNG `RGBA` com recorte *squircle* (e atualizar `public/favicon.svg` + `public/favicon.ico` com o mesmo contorno *squircle*), preservar intactos `public/apple-touch-icon.png` e `public/icons/icon-maskable-512.png`, e incrementar `STATIC_CACHE` em `public/sw.js` (`'canario-static-v1'` → `'canario-static-v2'`). *(Escopo de `public/**` explicitamente autorizado por este CR após aprovação).*
  - `AGT-QA-001` (`qa-and-ui-auditor`): estender `tests/e2e/slice6-offline-wrapped-push.spec.ts` para verificar programaticamente o modo de cor e pixels de canto dos PNGs (`any` = `RGBA` com cantos transparentes; `apple-touch-icon` e `maskable` = `RGB` opaco sem `tRNS`) e validar os 4 portões do CI (`GOV-CI-001`).
- **Impacto de cache (Service Worker, Navegador e Desktop Linux):**
  1. **Service Worker (`public/sw.js`):** como `STATIC_CACHE` usa *Stale-While-Revalidate* para `.png`/`.svg`/`.ico`, manter o mesmo nome de cache (`canario-static-v1`) faria clientes existentes receberem os ícones quadrados antigos no primeiro carregamento após deploy. Incrementar `STATIC_CACHE` para `'canario-static-v2'` aciona a limpeza automática no evento `activate` (`public/sw.js:21-34`), purgando imediatamente o cache de ícones antigos assim que o novo SW assumir controle.
  2. **Cache do PWA / Dock no Linux (Chromium/GNOME/KDE):** navegadores baseados em Chromium executam *manifest update check* periodicamente (em geral a cada ~24h ou na reabertura do app), comparando os bytes dos ícones baixados. Mesmo após o navegador atualizar o arquivo local em `~/.local/share/icons/`, o compositor/dock do Linux (GNOME Shell / Dash to Dock / KDE Plasma) pode manter o ícone anterior em cache de sessão até que o usuário **reinstale o PWA** (desinstalar + instalar novamente) ou reinicie o shell gráfico. Esse é um comportamento nativo do SO/Chromium e deve ser considerado na verificação local.
  3. **Cloudflare Workers Assets / CDN:** arquivos servidos de `dist/client/` são atualizados a cada deploy com novo ETag/conteúdo; manter os caminhos canônicos (`/icons/icon-192.png`, `/icons/icon-512.png`) evita quebra de referências em `public/manifest.webmanifest`, `public/sw.js` e `tests/e2e/slice6-offline-wrapped-push.spec.ts`.
- **Módulos / Superfícies afetados e riscos de regressão:**
  1. **Risco de regressão no iOS (`apple-touch-icon.png`):** aplicar transparência por engano em `public/apple-touch-icon.png` geraria cantos pretos ou artefatos no SpringBoard do iPhone. **Mitigação:** arquivo intocado + asserção automatizada exigindo `color_type === 2` e ausência de `tRNS`.
  2. **Risco de regressão no Android (`icon-maskable-512.png`):** aplicar transparência ou alterar escala em `public/icons/icon-maskable-512.png` quebraria o recorte adaptativo em launchers Android. **Mitigação:** arquivo intocado + asserção automatizada exigindo `color_type === 2` e ausência de `tRNS`.
  3. **Risco de recorte ou perda de nitidez em `192×192` e notificações Web Push:** a silhueta do canário não pode encostar nas curvas do *squircle* nem perder contraste em docks escuros. **Mitigação:** usar *squircle* com leve respiro externo transparente (~4%–5% por lado) e borda hairline sutil (`rgba(250, 250, 252, 0.10)`), mantendo a silhueta bem centralizada.
  4. **Offline / A11y:** sem impacto negativo; `STATIC_CACHE` atualizado continua servindo todos os ícones offline e nenhuma superfície DOM/ARIA é alterada.

---

## 4. Proposta de Solução

### 4.1 Geometria *Squircle* para `icon-192.png` e `icon-512.png` (`purpose: "any"`)
Gerar `public/icons/icon-192.png` (`192×192`) e `public/icons/icon-512.png` (`512×512`) como **PNGs `RGBA` (`color_type=6`, 8-bit com antialiasing)** a partir da identidade visual canônica do `CR-002` (`DS-001`):

1. **Contorno *squircle* (superelipse contínua estilo macOS/iOS/GNOME):**
   - Canvas `512×512` com fundo externo **100% transparente** (`alpha = 0`).
   - *Squircle* centralizado ocupando ~`92%` do canvas (`inset = 20px` em `512×512`, isto é, caixa útil `472×472` de `(20, 20)` a `(492, 492)` com curvatura contínua equivalente a raio `~106px` / superelipse $n \approx 4.8$–$5$), garantindo respiro visual proporcional aos demais ícones nativos do dock Linux (que não sangram 100% até a borda do bounding box).
   - Recorte (`<clipPath>`) aplicado sobre o fundo base `#090A0D` + brilhos radiais sutis (`#34D399` a `20%` e `#4C8DFF` a `16%`).
   - Contorno interno hairline sutil (`stroke="#FAFAFC"` com `stroke-opacity="0.10"`, `stroke-width="3"` em `512×512` / `~1.1px` em `192×192`) acompanhando o *squircle*, evitando que o fundo Obsidiana `#090A0D` se funda de forma invisível em docks escuros do Linux.
   - Silhueta canônica do canário (`M 124 338 ...`, asa `M 192 316 ...`, olho `cx="342" cy="180" r="10"`) centralizada em escala `0.90` dentro do *squircle*, mantendo margem confortável até os cantos curvos.
2. **Alinhamento opcional de `public/favicon.svg` e `public/favicon.ico` (recomendado):**
   - Aplicar o mesmo `<clipPath>` *squircle* (ocupando `100%` do `viewBox="0 0 512 512"` sem inset externo, para máxima legibilidade em `16×16`/`32×32`) em `public/favicon.svg` e regenerar `public/favicon.ico` (`16×16` + `32×32` com cantos transparentes), mantendo os caminhos canônicos (`M 124 338 ...`) para coerência visual nas abas do navegador e compatibilidade com `tests/e2e/slice6-offline-wrapped-push.spec.ts:541`.
3. **Preservação integral de iOS e Android:**
   - **Não alterar** `public/apple-touch-icon.png` (`180×180`, `RGB` opaco *full-bleed*).
   - **Não alterar** `public/icons/icon-maskable-512.png` (`512×512`, `RGB` opaco *full-bleed*, escala `0.78`).
4. **Invalidação de cache no Service Worker (`public/sw.js`):**
   - Atualizar `const STATIC_CACHE = 'canario-static-v1';` (linha 9) para `const STATIC_CACHE = 'canario-static-v2';` para purgar automaticamente os PNGs quadrados em cache na ativação do SW.
   - Manter `public/manifest.webmanifest` com os mesmos caminhos limpos (`/icons/icon-192.png`, `/icons/icon-512.png`, `/icons/icon-maskable-512.png`) e separação explícita `any` vs `maskable`.

### 4.2 Alternativa avaliada (descartada)
- **Usar `purpose: "any maskable"` em um único ícone:** descartada por contrariar as diretrizes PWA e o `CR-002` — se o arquivo tiver cantos transparentes, quebra o `maskable` no Android; se for opaco *full-bleed*, mantém o quadrado no Linux/Desktop. A separação já adotada em `public/manifest.webmanifest` (`any` arredondado transparente + `maskable` opaco *full-bleed* + `apple-touch-icon` opaco *full-bleed*) é o padrão canônico multiplataforma.

---

## 5. Critérios Objetivos de Aceitação

- [x] **Ícones `purpose: "any"` arredondados (*squircle*) com transparência:** `public/icons/icon-192.png` (`192×192`) e `public/icons/icon-512.png` (`512×512`) são PNGs válidos `RGBA` (`color_type === 6`), com os 4 cantos extremos (`(0,0)`, `(w-1,0)`, `(0,h-1)`, `(w-1,h-1)`) 100% transparentes (`alpha === 0`) e o interior opaco, exibindo o contorno *squircle* com borda hairline sutil e a silhueta canônica do Canário (`DS-001` / `CR-002`).
- [x] **Favicon alinhado:** `public/favicon.svg` mantém a geometria canônica (`M 124 338 ...`) com recorte *squircle* sem fundo quadrado nos cantos, e `public/favicon.ico` (`16×16` + `32×32`) reflete o mesmo contorno.
- [x] **Zero regressão em iOS (`apple-touch-icon.png`):** `public/apple-touch-icon.png` permanece `180×180`, PNG `RGB` estritamente opaco (`color_type === 2`, sem chunk `tRNS`), *full-bleed* sem cantos arredondados pré-recortados.
- [x] **Zero regressão em Android (`icon-maskable-512.png`):** `public/icons/icon-maskable-512.png` permanece `512×512`, PNG `RGB` estritamente opaco (`color_type === 2`, sem chunk `tRNS`), *full-bleed* com a silhueta na *safe zone* de `80%`.
- [x] **Invalidação de cache do Service Worker:** `public/sw.js` incrementa `STATIC_CACHE` para `'canario-static-v2'` mantendo `icon: '/icons/icon-192.png'` em `showNotification`.
- [x] **Manifesto e HTML íntegros:** `public/manifest.webmanifest` mantém as 3 entradas (`192×192 any`, `512×512 any`, `512×512 maskable`) e `index.html` mantém as 3 tags `<link>` de ícone + `<link rel="manifest">`, todos servidos em `dist/client/` com HTTP `200` e `Content-Type` de imagem válido.
- [x] **Teste automatizado de regressão:** `tests/e2e/slice6-offline-wrapped-push.spec.ts` verifica programaticamente `color_type === 6` + transparência nos cantos para `/icons/icon-192.png` e `/icons/icon-512.png`, e `color_type === 2` + ausência de `tRNS` para `/apple-touch-icon.png` e `/icons/icon-maskable-512.png`.
- [x] **4 portões do CI (`GOV-CI-001`) verdes:** `validate-docs.py --strict-approved`, `typecheck`, `lint`, `test:unit`, `test:components`, `test:integration`, `build` e `test:e2e` passando sem violações `axe-core`.

---

## 6. Verificação e Fechamento

- **Data de verificação:** `2026-12-30`
- **Branch de entrega:** `feat/cr-021-pwa-desktop-rounded-app-icon`
- **Parecer Independente (`AGT-QA-001`):** **Aprovado** (0 defeitos críticos, 0 sérios, 0 menores).
- **Commits auditados:**
  - `bcc0c3a` — `docs(cr): registrar solicitação aprovada CR-021 para ícone squircle PWA desktop`
  - `36e5dfd` — `feat(pwa): arredondar ícones any e favicons em squircle e invalidar cache do SW (CR-021)` (`AGT-FE-001`, estritamente `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/favicon.svg`, `public/favicon.ico`, `public/sw.js`; `public/apple-touch-icon.png` e `public/icons/icon-maskable-512.png` preservados intocados)
  - `ec0d160` — `test(e2e): validar transparência RGBA squircle nos ícones any, opacidade RGB em iOS/maskable e cache v2 do SW (CR-021)` (`AGT-QA-001`, estritamente `tests/e2e/slice6-offline-wrapped-push.spec.ts`)
- **Evidências dos 4 portões do CI (`GOV-CI-001`):**
  - `python3 scripts/validate-docs.py --strict-approved`: **PASSOU** (29 documentos canônicos e 66 arquivos Markdown válidos)
  - `npm run typecheck`: **PASSOU** (0 erros)
  - `npm run lint`: **PASSOU** (0 erros / 0 warnings)
  - `npm run test:unit`: **PASSOU** (19 arquivos, 97/97 testes)
  - `npm run test:components`: **PASSOU** (25 arquivos, 152/152 testes)
  - `npm run test:integration` (PostgreSQL 16 via Podman): **PASSOU** (14 arquivos, 63/63 testes)
  - `npm run build`: **PASSOU** (`dist/canario` + `dist/client/` contendo todos os assets)
  - `npm run test:e2e` (`iphone-390` + `desktop-1920` + `axe-core` WCAG 2.1 AA): **PASSOU** (179 passed, 1 skipped; 0 violações críticas/sérias)
