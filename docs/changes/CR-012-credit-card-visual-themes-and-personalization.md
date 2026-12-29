---
doc_id: CR-012
title: Repaginação Visual da Wallet de Cartões com Temas Dark-First, Detecção Automática e Personalização Manual
status: verified
normative: false
owner_scope: change-management
change_level: 2
depends_on:
  - GOV-006
  - DS-001
  - DS-002
  - DB-001
  - CTR-001
  - UX-002
last_updated: 2026-12-29
---

# Solicitação de Mudança `CR-012` — Repaginação Visual da Wallet de Cartões com Temas Dark-First, Detecção Automática e Personalização Manual

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** Wallet de Cartões de Crédito em `/painel` (`UX-SCR-001`) e `/carteira/cartoes` (`UX-SCR-003`), além do formulário `CardFormSheet` (criação e edição de cartões), em Mobile iOS PWA (`390×844`) e Desktop (`≥ 1024px`).
- **Sintoma observado:**
  1. Atualmente, os cartões da Wallet exibem apenas 4 gradientes genéricos escolhidos de forma pseudoaleatória por *hash* do UUID (`cardId`) somado ao índice do array — completamente desconectados da identidade do banco/cartão do usuário (ex.: um "Nubank" pode aparecer âmbar, um "Itaú" pode aparecer azul claro, e a ordem muda visualmente quando a lista é reordenada por próximo vencimento).
  2. Não existe qualquer mecanismo de inferência visual pelo nome do cartão nem opção para o usuário escolher ou alterar manualmente a cor/tema de um cartão na criação ou edição.
  3. Os gradientes atuais estão *hardcoded* em TypeScript dentro do componente de feature (`src/web/features/cards/card-wallet-stack.tsx`) usando `color-mix(...)` inline, em vez de tokens semânticos curados em `src/web/styles/tokens.css`.
- **Comportamento esperado:**
  1. **Paleta curada *dark-first* brasileira:** Cartões na Wallet (`/painel` e `/carteira/cartoes`) com aparência repaginada, inspirada nas identidades visuais dos principais bancos/cartões do Brasil, mantendo a sobriedade *dark-first* do Canário 1.0 e **contraste WCAG 2.1 AA `≥ 4.5:1`** em 100% dos textos e valores monetários (incluindo `text.primary`, `text.secondary`, `semantic.warning` e `semantic.danger`).
  2. **Detecção automática pelo nome:** Ao criar um cartão (ou ao exibir cartões já existentes sem tema manual salvo), o sistema infere automaticamente o tema mais adequado a partir do `name` do cartão, com fallback sóbrio (`obsidian`) quando o banco não for reconhecido.
  3. **Personalização manual (*override*):** O usuário pode escolher livremente outro tema na criação ou edição do cartão — ou voltar ao modo **`Automático`** — caso a detecção automática não corresponda ao esperado ou ele prefira outro visual.

---

## 2. Diagnóstico Comprovado no Código Atual

Inspeção somente-leitura realizada nos arquivos reais do repositório:

1. **Renderização e definição atual de cores na Wallet (`src/web/features/cards/card-wallet-stack.tsx`):**
   - **Linhas 40–45 (`CARD_SURFACE_GRADIENTS`):** define 4 strings CSS `linear-gradient(135deg, ...)` inline misturando `--color-accent-interactive` (`18%`), `--color-surface-elevated`, `--color-semantic-warning` (`14%`) e `--color-semantic-info` (`16%`) com `--color-surface-card` / `--color-surface-canvas`.
   - **Linhas 47–56 (`resolveCardGradient`):** calcula um *hash* polinomial de `card.cardId`, soma `fallbackIndex` (`originalIndex` no array `cards`, linha 112) e faz módulo `4`, aplicando o resultado via atributo `style={...}` no `<button>` do cartão (linha 131). Como `originalIndex` varia conforme a ordenação dinâmica por próximo vencimento (`BR-013`), o mesmo cartão pode até trocar de cor quando outra fatura vence antes.
   - **Linhas 7–20 (`CardWalletStackItem`):** não recebe `visualTheme` nem `resolvedVisualTheme`.
   - **Linhas 144–216 (textos e valores sobre a superfície do cartão):** renderizam `text-text-primary` (`#FAFAFC`), `text-text-secondary` (`#B2B7C4`), `text-semantic-warning` (`#F5B027`, linha 197 em "Falta reservar"), `text-semantic-danger` (`#FB7185`, linha 210 quando `availableLimitCents < 0`) e `<Badge>` (`neutral`, `warning`, `info`, `positive`, linhas 147, 149, 167).
2. **Tokens de Design System (`src/web/styles/tokens.css`):**
   - **Linhas 8–112:** declara apenas os tokens globais de superfície (`surface.canvas`, `surface.card`, `surface.subtle`, `surface.elevated`), texto e semântica financeira. **Não há nenhum token de tema visual de cartão** (`--card-theme-*`).
   - **Contrato automatizado (`tests/components/ui/tokens-contract.test.ts`, linhas 91–106):** valida ausência de cores hexadecimais literais fora de `tokens.css` em `src/web/components/ui/**` (`DS-GOV-001`).
3. **Formulário de criação e edição (`src/web/features/cards/card-sheets.tsx`):**
   - **Linhas 85–121 e 352–468 (`CardFormSheet`):** possui apenas os campos `name`, `limitCents`, `closingDay`, `dueDay` e `defaultAccountId`. Não há campo nem seletor de aparência/tema visual.
   - **Linhas 168–204:** envia apenas `{ name, limitCents, closingDay, dueDay, defaultAccountId }` (e `expectedVersion` no `PATCH`).
4. **Páginas consumidoras da Wallet:**
   - **`src/web/features/cards/cards-page.tsx` (linhas 218–235):** mapeia `activeCards` (`CreditCardSummaryDto`) para `CardWalletStackItem` sem propriedade de tema.
   - **`src/web/features/dashboard/dashboard-page.tsx` (linhas 256–274 e 984–988):** mapeia `data.walletCards` (`WalletCardSummaryDto`) para `CardWalletStackItem` sem propriedade de tema.
5. **Banco de Dados e Migrations (`src/server/db/schema/cards.ts` e `drizzle/`):**
   - **Linhas 22–48 (`creditCards`):** colunas atuais são `id`, `user_id`, `name`, `limit_cents`, `closing_day`, `due_day`, `default_account_id`, `archived_at`, `version`, `created_at`, `updated_at`. Não existe coluna para tema/cor do cartão.
   - **`drizzle/meta/_journal.json`:** última migration aplicada é `0006_cultured_morlun.sql` (`idx: 6`). A nova migration será `0007_*.sql`.
6. **Domínio, Contratos e Serviços Backend:**
   - **`src/domain/cards.ts` (linhas 1–292):** não contém catálogo de temas nem função de inferência pelo nome.
   - **`src/domain/contracts/cards.ts` (linhas 29–72, 102–155):** `createCreditCardSchema`, `updateCreditCardSchema` (com `.strict()` e `.refine(...)`), `creditCardSummarySchema` e `invoiceDetailResponseSchema.card` não incluem `visualTheme` / `resolvedVisualTheme`.
   - **`src/domain/contracts/dashboard.ts` (linhas 83–100):** `walletCardSummarySchema` não inclui `visualTheme` / `resolvedVisualTheme`.
   - **`src/server/modules/cards/service.ts` (linhas 297–312, 368–381, 431–448, 698–707):** `buildCardSummaries`, `createCard`, `updateCard` e `getInvoiceDetail` não persistem nem projetam tema visual.
   - **`src/server/modules/dashboard/service.ts` (linhas 88–94, 313–324, 613–674):** a CTE `active_cards` seleciona apenas `id, name, limit_cents, closing_day, due_day` e monta `WalletCardSummaryDto` sem tema visual.

---

## 3. Especificações Normativas a Atualizar Antes do Código (Nível 2 — `GOV-SCM-001`)

Por se tratar de evolução **Nível 2** (altera esquema de dados, contratos públicos da API, tokens do Design System e interação de tela), **as 5 especificações normativas abaixo devem ser atualizadas e validadas antes da implementação em código**:

| Documento | Seção / Unidade Exata | Alteração Normativa Necessária |
| :--- | :--- | :--- |
| **`DS-001`** (`docs/design/01-visual-identity-and-tokens.md`) | Seção **2.1 (`DS-TOK-002`)** ou nova subseção **2.5 (`DS-TOK-008` — Paleta Curada de Cartões da *Wallet*)** | Registrar formalmente os 10 temas *dark-first* de cartões (`obsidian`, `purple`, `orange`, `red`, `blue`, `navy`, `green`, `teal`, `gold`, `graphite`), seus pares de parada de gradiente (`stop-1` → `stop-2`), bordas sutis e *swatches*, atestando contraste WCAG 2.1 AA `≥ 4.5:1` contra `text.primary`, `text.secondary`, `semantic.warning` e `semantic.danger`. |
| **`DS-002`** (`docs/design/04-component-catalog-and-states.md`) | **`DS-COMP-006`** (*Wallet* de Cartões), **`DS-A11Y-001`** (itens 1 e 3) e **`DS-GOV-001`** (item 1) | Atualizar `DS-COMP-006` para especificar que cada cartão da *Wallet* consome exclusivamente um dos 10 temas canônicos de `DS-001` (resolvido automaticamente pelo nome ou sobrescrito manualmente), sem *hash* aleatório por UUID; incluir em `DS-A11Y-001` o contraste `≥ 4.5:1` em todos os temas de cartão e a operabilidade por teclado/leitor de tela do seletor de aparência (`radiogroup`/`radio`); explicitar em `DS-GOV-001` que os tokens de temas de cartão também são exclusivos de `DS-001`/`tokens.css` (proibindo hex avulso em componentes). |
| **`DB-001`** (`docs/architecture/02-data-model-and-performance.md`) | Seção **2.3 (`DB-SCH-001` — `credit_cards`)** | Documentar a coluna opcional `visual_theme (TEXT NULL)` em `credit_cards` com constraint `CHECK (visual_theme IS NULL OR visual_theme IN ('obsidian', 'purple', 'orange', 'red', 'blue', 'navy', 'green', 'teal', 'gold', 'graphite'))`, onde `NULL` representa detecção automática pelo `name` e valor preenchido representa personalização manual. *(Aproveitar para alinhar a nota de `closing_day`/`due_day` que já está `1..31` no código/migration.)* |
| **`CTR-001`** (`docs/architecture/03-contracts-and-interfaces.md`) | Seções **2.1 (`GET /api/v1/dashboard` → `walletCards`)**, **2.3 (`GET/POST/PATCH /api/v1/cards`, `GET /api/v1/invoices/:id`)** e **4 (`CTR-DS-001`, item 1)** | Adicionar `visualTheme: CardVisualTheme \| null` (override salvo; `null` = automático) e `resolvedVisualTheme: CardVisualTheme` (tema efetivo resolvido no domínio) nos contratos de leitura e `visualTheme?: CardVisualTheme \| null` nos payloads de `POST /api/v1/cards` e `PATCH /api/v1/cards/:id`. Incluir os tokens de tema de cartão em `CTR-DS-001` item 1 como fonte única em `src/web/styles/tokens.css`. |
| **`UX-002`** (`docs/design/03-screens-and-interaction-specs.md`) | **`UX-SCR-001`** (Coluna Secundária → *Wallet* de Cartões) e **`UX-SCR-003`** (`/carteira/cartoes`) | Documentar que os cartões na *Wallet* de `/painel` e `/carteira/cartoes` exibem o tema *dark-first* inferido automaticamente pelo nome (ou personalizado pelo usuário) e que o formulário de cadastro/edição de cartão (`CardFormSheet`) expõe o seletor compacto de **Aparência** (`Automático` + 10 temas curados com pré-visualização imediata). |

---

## 4. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 2 (Evolução `1.1+`)** — altera banco (`credit_cards`), contrato público da API (`CTR-001`), tokens do Design System (`DS-001`/`DS-002`) e interface (`UX-002`), sem alterar regras contábeis (`BR-001`–`BR-013`).
- **Papéis da Onda 3 envolvidos:**
  1. Atualização de specs normativas (`DS-001`, `DS-002`, `DB-001`, `CTR-001`, `UX-002`) — pré-requisito obrigatório;
  2. **`AGT-UI-001`** (`src/web/styles/tokens.css` e eventuais ajustes em `src/web/components/ui/**` + `tests/components/ui/tokens-contract.test.ts`);
  3. **`AGT-BE-001`** (`src/domain/cards.ts`, `src/domain/contracts/cards.ts`, `src/domain/contracts/dashboard.ts`, `src/server/db/schema/cards.ts`, `drizzle/0007_*.sql`, `src/server/modules/cards/service.ts`, `src/server/modules/dashboard/service.ts` + testes unitários/integração Postgres);
  4. **`AGT-FE-001`** (`src/web/features/cards/card-wallet-stack.tsx`, `src/web/features/cards/card-sheets.tsx`, `src/web/features/cards/cards-page.tsx`, `src/web/features/dashboard/dashboard-page.tsx` + testes de componentes);
  5. **`AGT-QA-001`** (E2E Playwright em Mobile `390×844` e Desktop `1920×1080`, auditoria `axe-core` WCAG 2.1 AA sobre todos os temas e verificação de zero overflow/truncamento).

### Impacto Detalhado por Dimensão

1. **Migration Drizzle em `credit_cards` e Retrocompatibilidade com Cartões Existentes:**
   - Nova migration `drizzle/0007_*.sql`: `ALTER TABLE "credit_cards" ADD COLUMN "visual_theme" text;` + `ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_visual_theme_valid" CHECK ("visual_theme" IS NULL OR "visual_theme" IN (...));`.
   - **Zero downtime e zero backfill destrutivo:** todos os cartões já existentes no banco Neon permanecem com `visual_theme = NULL`, entrando automaticamente no modo **Automático** (`resolveCardVisualTheme(card.name, null)`). Um cartão existente chamado *"Nubank"* passa imediatamente a exibir o tema `purple`; *"Itaú Black"* ou *"Inter"* passa a exibir o tema correspondente; nomes genéricos (ex.: *"Cartão Principal"*) caem no fallback sóbrio `obsidian`.
   - **Migração ETL legada (`src/server/migration/`):** não precisa de alteração obrigatória, pois `visual_theme` tem default `NULL` e inferência automática imediata no carregamento.
2. **Contrato API e Performance (`MOD-004` / `MOD-006`):**
   - `GET /api/v1/cards`, `POST /api/v1/cards`, `PATCH /api/v1/cards/:id`, `GET /api/v1/invoices/:id` e `GET /api/v1/dashboard` passam a retornar `visualTheme` (`CardVisualTheme | null`) e `resolvedVisualTheme` (`CardVisualTheme`).
   - Em `getDashboardOverview` (`src/server/modules/dashboard/service.ts`), basta projetar `cc.visual_theme AS "visualTheme"` na CTE `active_cards` já existente — **zero queries adicionais** e impacto desprezível em CPU (`< 0.1 ms`, preservando com folga o orçamento de 10 ms do Cloudflare Workers e `p95 ≤ 500 ms`).
   - `POST /api/v1/cards` e `PATCH /api/v1/cards/:id` mantêm `.strict()` no Zod, aceitando `visualTheme?: CardVisualTheme | null`, e o `.refine(...)` de `updateCreditCardSchema` passa a considerar `payload.visualTheme !== undefined` para permitir alterar exclusivamente a aparência do cartão.
   - Alterar tema do cartão permanece *online-only* (assim como toda edição estrutural de cartão em `CTR-OFF-001` e `CardFormSheet`).
3. **Tokens em `src/web/styles/tokens.css` e Governança Visual (`DS-GOV-001`):**
   - 100% das cores hexadecimais, gradientes, bordas sutis e *swatches* dos 10 temas ficam declarados em `src/web/styles/tokens.css` (via variáveis CSS `--card-theme-<id>-*` e utilitários/seletores `[data-card-theme="<id>"]`), eliminando o `CARD_SURFACE_GRADIENTS` inline de `card-wallet-stack.tsx` e preservando integralmente `tests/components/ui/tokens-contract.test.ts`.
4. **Contraste WCAG 2.1 AA em Todos os Temas (`DS-A11Y-001`):**
   - Na direção aprovada (**Opção B — *Obsidiana + Glow de Marca***), cada cartão combina base escura obsidiana com iluminação radial vibrante no canto superior direito + brilho secundário sutil no canto inferior esquerdo + borda tingida na cor da marca. Mesmo no pixel mais iluminado do *glow* radial, todos os 10 temas mantêm contraste verificado `≥ 4.5:1`:
     - `text.primary` (`#FAFAFC`): **`8.69:1` a `11.12:1`** (AAA)
     - `text.secondary` (`#B2B7C4`): **`4.51:1` a `5.78:1`** (AA/AA+)
     - `semantic.warning` (`#F5B027`, "Falta reservar") e `semantic.danger` (`#FB7185`, limite negativo): sobre a base obsidiana inferior e com pílula escura discreta (`rgba(9, 10, 13, 0.56)`), atingem **`≥ 8.14:1`** e **`≥ 5.71:1`** (AA+/AAA).
   - **Atenção especial a `<Badge>` sobre cartões coloridos:** nos badges de status/reserva (`Aberta`, `Fechada`, `Parcial`, `Paga`, `Reservada`, `X% reservada`), utilizar superfície escura translúcida dedicada de cartão (definida em `tokens.css`) e validar via `axe-core` contraste `≥ 4.5:1` nos 10 temas.
5. **Layout Mobile (`390×844`) e Desktop (`≥ 1024px`):**
   - **Wallet:** mantém exatamente a mesma anatomia física empilhada (`rounded-wallet` `18px`, cartão ativo expandido na base, zero truncamento de valores monetários, zero overflow horizontal).
   - **`CardFormSheet`:** o seletor de aparência usa grade compacta de 5 colunas × 2 linhas (`grid-cols-5 gap-2.5`) com alvos de toque `≥ 44×44px` (`min-h-11 min-w-11`), precedida por opção explícita **`Automático`** e uma mini pré-visualização ao vivo do cartão — cabendo confortavelmente em `390px` sem rolagem horizontal nem empilhamento de modais.
6. **Riscos de Regressão:**
   - Quebra de validação estrita Zod (`.strict()`) caso algum cliente/teste envie payload inesperado ou `updateCreditCardSchema` rejeite PATCH contendo apenas `{ visualTheme, expectedVersion }`;
   - Regressão no `tokens-contract.test.ts` se algum código TSX introduzir cor hexadecimal literal;
   - Regressão de contraste em badges ou no valor negativo de limite disponível sobre temas mais saturados (`orange`, `red`, `green`, `gold`);
   - Divergência visual entre `/painel` e `/carteira/cartoes` caso um dos dois omita `resolvedVisualTheme` no mapeamento para `CardWalletStack`.

---

## 5. Proposta de Solução

### 5.1 Paleta Curada *Dark-First* de 10 Temas — Direção Aprovada: *Obsidiana + Glow de Marca* (`CARD_VISUAL_THEMES`)

Identificadores semânticos de paleta (neutros, agnósticos de marcas registradas e escaláveis) validados empiricamente no protótipo interativo (**Opção B — *Obsidiana + Glow de Marca***), com contraste WCAG 2.1 AA verificado mesmo no ponto mais claro do *glow* radial:

| ID do Tema | Rótulo PT-BR | Base Obsidiana (`145deg`) | *Glow* Radial Primário (topo-dir.) + Borda | Contraste mín. `text.primary` / `text.secondary` | Referência Visual (Bancos / Cartões BR) |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `obsidian` | **Obsidiana** | `#1A1E27` → `#0E1015` | `rgba(148, 163, 184, 0.22)` · borda `0.30` | `10.78:1` / `5.60:1` | **Fallback padrão**, C6 / C6 Carbon, XP, Rico, Avenue, Apple Card, Black/Carbon |
| `purple` | **Roxo** | `#191523` → `#0E0C14` | `rgba(168, 85, 247, 0.38)` · borda `0.42` | `10.28:1` / `5.34:1` | Nubank, Nu, Roxinho, Ultravioleta |
| `orange` | **Laranja** | `#1E1714` → `#110D0B` | `rgba(249, 115, 22, 0.38)` · borda `0.44` | `8.69:1` / `4.51:1` | Itaú, Itaucard, Banco Inter, Inter, Magalu |
| `red` | **Vermelho** | `#1F1418` → `#110B0D` | `rgba(244, 63, 94, 0.36)` · borda `0.42` | `10.48:1` / `5.44:1` | Bradesco, Santander, SX, Claro Pay, Renner |
| `blue` | **Azul** | `#131A26` → `#0B0E16` | `rgba(59, 130, 246, 0.38)` · borda `0.42` | `9.57:1` / `4.97:1` | **Mercado Pago**, Caixa, Digio, Pan, Banrisul, Trigg, Smiles |
| `navy` | **Marinho** | `#141827` → `#0B0D17` | `rgba(99, 102, 241, 0.34)` · borda `0.40` | `11.12:1` / `5.78:1` | BTG Pactual, Safra, Personnalité, Azul, Latam Pass, Amex |
| `green` | **Verde** | `#121D1A` → `#0A110F` | `rgba(16, 185, 129, 0.34)` · borda `0.40` | `8.77:1` / `4.55:1` | PicPay, Sicredi, Sicoob, Next, Stone, PagBank, Original, Wise |
| `teal` | **Petróleo** | `#121C1F` → `#0A1012` | `rgba(20, 184, 166, 0.34)` · borda `0.40` | `8.71:1` / `4.53:1` | Neon, Nomad, Porto Seguro / Porto Bank, Cora, InfinitePay |
| `gold` | **Dourado** | `#1D1A12` → `#100E0A` | `rgba(234, 179, 8, 0.28)` · borda `0.42` | `8.94:1` / `4.64:1` | Banco do Brasil (BB / Ourocard), Will Bank, Gold, Elo Nanquim |
| `graphite` | **Titânio** | `#1D212B` → `#111319` | `rgba(203, 213, 225, 0.22)` · borda `0.36` | `8.70:1` / `4.52:1` | Platinum, Prata/Silver, Credicard, Hipercard, Samsung Itaú |

> **Acabamento visual dos cartões:** cada tema combina o corpo escuro obsidiana (`145deg`), *glow* radial vibrante no topo-direito, segundo *glow* suave (`16%–20%`) na base-esquerda, brilho especular sutil no topo (`highlight.specular`) e borda luminosa na cor da marca — tudo centralizado em `src/web/styles/tokens.css`. Alertas semânticos no cartão (`Falta reservar` e limite disponível negativo) usam pílula escura discreta (`rgba(9, 10, 13, 0.56)`) garantindo contraste `≥ 5.7:1`.

### 5.2 Regra de Detecção Automática no Domínio (`src/domain/cards.ts`)

Criar duas funções puras e determinísticas compartilhadas entre backend e frontend:

- `inferCardVisualTheme(cardName: string): CardVisualTheme`:
  1. Normaliza o texto: `trim()`, `toLowerCase()`, remoção de acentos via `normalize('NFD').replace(/[\u0300-\u036f]/g, '')` e substituição de pontuação por espaço;
  2. Avalia correspondência por **fronteira de palavra/token** (evitando falsos positivos em substrings como `"nu"` dentro de `"anual"`, `"inter"` dentro de `"internacional"`, `"bb"` dentro de `"hobby"`, `"pan"` dentro de `"padaria"`):
     - **Prioridade 1 — Instituições / Marcas específicas:**
       - `nubank`, `roxinho`, `ultravioleta`, token isolado `nu` → `purple`
       - `personnalite`, `btg`, `pactual`, `safra`, `latam`, `amex`, `american express`, `azul itau`, `tudoazul` → `navy` *(avaliado antes de `itau` para que `"Itaú Personnalité"` ou `"Azul Itaú"` ganhe `navy`)*
       - `banco do brasil`, `ourocard`, token isolado `bb`, `will`, `willbank`, `will bank` → `gold`
       - `itau`, `itaucard`, `magalu`, `banco inter`, token isolado `inter` → `orange`
       - `bradesco`, `santander`, `sx`, `renner`, `claro pay` → `red`
       - `caixa`, `mercado pago`, `mercadopago`, `digio`, `banrisul`, `banco pan`, token isolado `pan`, `trigg`, `smiles` → `blue`
       - `picpay`, `sicredi`, `sicoob`, `next`, `stone`, `pagbank`, `pagseguro`, `original`, `wise` → `green`
       - `neon`, `nomad`, `porto`, `porto bank`, `porto seguro`, `cora`, `infinitepay` → `teal`
       - `c6`, `xp`, `rico`, `avenue`, `apple card` → `obsidian`
       - `credicard`, `hipercard`, `samsung` → `graphite`
     - **Prioridade 2 — Categorias / Metais (quando nenhuma marca acima casar):**
       - `black`, `carbon`, `infinite`, `obsidian`, `obsidiana`, `preto` → `obsidian`
       - `gold`, `ouro`, `dourado`, `nanquim` → `gold`
       - `platinum`, `prata`, `silver`, `titanio`, `titanium`, `grafite` → `graphite`
       - `roxo`, `purple` → `purple`; `laranja`, `orange` → `orange`; `vermelho`, `red` → `red`; `azul`, `blue` → `blue`; `verde`, `green` → `green`
     - **Fallback padrão:** `'obsidian'`.
- `resolveCardVisualTheme(cardName: string, visualTheme?: CardVisualTheme | null): CardVisualTheme`:
  - Retorna `visualTheme` se for um tema válido não-nulo; caso contrário, retorna `inferCardVisualTheme(cardName)`.

### 5.3 Persistência e Decisão de Modelagem (`TEXT NULL + CHECK` vs. `pgEnum`)

- **Recomendado:** coluna `visual_theme TEXT` (`nullable`, default `NULL`) em `credit_cards` com `CHECK (visual_theme IS NULL OR visual_theme IN ('obsidian', 'purple', 'orange', 'red', 'blue', 'navy', 'green', 'teal', 'gold', 'graphite'))`.
  - **Por quê:** `NULL` modela nativamente o estado **"Automático"** (cartões existentes herdam detecção automática sem backfill destrutivo e acompanham renomeações); evoluir a paleta no futuro exige apenas atualizar o `CHECK` em vez de `ALTER TYPE ... ADD VALUE`.
- **Alternativa avaliada:** `pgEnum('card_visual_theme', CARD_VISUAL_THEMES)` nullable. Garantiria tipo nominal no Postgres, mas torna adições/remoções futuras de temas mais rígidas em migrations transacionais.

### 5.4 Comportamento do Seletor Manual no `CardFormSheet` (Interface Enxuta — Zero Prosa Didática)

1. **Restrição estrita de copy (`DS-PRIN-001` / `DS-GOV-001`):** **não exibir** textos explicativos redundantes como `"Detecção automática pelo nome ou personalização manual livre"`, `"(detectado pelo nome)"` ou `"(escolha manual)"`. O formulário deve ser autoexplicativo por visual e rótulos curtos.
2. **Estado inicial ao criar cartão:** `visualTheme = null` (pílula **`Automático`** ativa). Conforme o usuário digita o nome (ex.: `"Mercado Pago"`, `"Nubank"`, `"Itaú Personnalité"`), a mini pré-visualização compacta do cartão atualiza a aparência em tempo real exibindo apenas nome do cartão e resumo limpo (sem legendas didáticas).
3. **Override manual:** tocar em qualquer um dos 10 *swatches* seleciona aquele tema explicitamente (`visualTheme = '<id>'`), exibindo `CheckIcon` + borda `accent.interactive`. Renomear o cartão a partir daí **não** sobrescreve a escolha manual do usuário.
4. **Retorno ao automático:** a pílula **`Automático`** no cabeçalho do bloco **`Aparência`** permite voltar `visualTheme = null` a qualquer momento tanto na criação quanto na edição.
5. **Acessibilidade:** o grupo de seleção usa `role="radiogroup"` com `aria-label="Aparência"`, cada opção usa `role="radio"`, `aria-checked`, `aria-label` descritivo em Português (ex.: `"Automático"`, `"Roxo"`, `"Azul"`, `"Laranja"`), navegação por teclado e área de toque `≥ 44×44px` em mobile.

---

## 6. Critérios Objetivos de Aceitação

- [x] **Specs normativas atualizadas antes do código:** `DS-001`, `DS-002` (`DS-COMP-006`, `DS-A11Y-001`, `DS-GOV-001`), `DB-001`, `CTR-001` e `UX-002` atualizados, validados com `python3 scripts/validate-docs.py --strict-approved` e consistentes entre si.
- [x] **Persistência e retrocompatibilidade:** migration Drizzle `0007_*.sql` adiciona `credit_cards.visual_theme` (`TEXT NULL` com `CHECK` dos 10 temas); cartões já existentes (`visual_theme = NULL`) recebem automaticamente `resolvedVisualTheme` coerente com o nome (ou `obsidian` no fallback) em `GET /api/v1/cards` e `GET /api/v1/dashboard`.
- [x] **Detecção automática determinística:** testes unitários em `tests/unit/domain/cards.test.ts` cobrem normalização de acentos/caixa, fronteira de palavras (sem falsos positivos como `"Anual"`, `"Internacional"`, `"Hobby"`), prioridade de marcas compostas (`"Itaú Personnalité"` → `navy`, `"Nubank Ultravioleta"` → `purple`, `"Banco Inter"` → `orange`, `"Banco do Brasil"` → `gold`, `"Bradesco"` → `red`, `"Mercado Pago"` e `"Caixa"` → `blue`, `"PicPay"` → `green`, `"Neon"` → `teal`, `"C6 Carbon"` → `obsidian`, `"Credicard"` → `graphite`) e fallback `obsidian`.
- [x] **Override manual e retorno ao automático:** testes de integração Postgres (`tests/integration/mod004-credit-cards.test.ts` e `mod006-dashboard.test.ts`) comprovam criação com tema automático (`null`), criação com override manual, `PATCH` alterando exclusivamente `visualTheme` (inclusive resetando para `null` = automático), rejeição `422` para tema inválido e paridade exata de `resolvedVisualTheme` entre `/api/v1/cards` e `/api/v1/dashboard`.
- [x] **Governança de tokens e WCAG 2.1 AA:** 100% das cores/gradientes de temas residem em `src/web/styles/tokens.css` (zero hex avulso em TSX; `tokens-contract.test.ts` verde) e todos os 10 temas passam contraste `≥ 4.5:1` sem violações `axe-core` (incluindo badges e limite disponível negativo).
- [x] **UX responsiva Mobile (`390×844`) e Desktop (`1920×1080`):** testes de componente e E2E Playwright validam pré-visualização ao vivo ao digitar o nome do cartão, troca manual de cor em `CardFormSheet`, renderização coerente na Wallet de `/painel` e `/carteira/cartoes`, alvos de toque `≥ 44px`, zero overflow horizontal e zero truncamento de valores monetários.
- [x] **4 portões do CI (`GOV-CI-001`) verdes:** `typecheck`, `lint`, `test` (unitários, componentes, integração Postgres) e `e2e` Playwright sem regressões.

---

## 7. Verificação e Fechamento

- **Branch:** `feat/cr-012-credit-card-visual-themes`
- **Commits auditados (sequência canônica Onda 3):**
  1. `b57313f` — `docs(CR-012): atualizar especificações normativas para temas visuais de cartões` (revisado e aprovado por `AGT-GOV-001` / `doc-guardian`)
  2. `fd8d52d` — `feat(design-system): adicionar tokens e seletores dos 10 temas dark-first de cartões (CR-012)` (`AGT-UI-001`)
  3. `cf5596d` — `feat(cartoes): adiciona temas visuais, inferencia automatica e persistencia no backend (CR-012)` (`AGT-BE-001`)
  4. `e8b6a6c` — `feat(web): aplica temas visuais na Wallet de cartões e seletor de aparência no CardFormSheet (CR-012)` (`AGT-FE-001`)
  5. `e1ac77a` — `test(e2e): audita temas visuais de cartões, contraste WCAG 2.1 AA e personalização manual (CR-012)` (`AGT-QA-001`)
- **Evidências dos 4 portões do CI (`GOV-CI-001`):**
  - `python3 scripts/validate-docs.py --strict-approved`: **PASS** (29 documentos canônicos e 57 arquivos Markdown validados)
  - `npm run typecheck`: **PASS** (0 erros)
  - `npm run lint`: **PASS** (0 erros/warnings)
  - `npm run test:unit`: **PASS** (19/19 arquivos, 90/90 testes)
  - `npm run test:components`: **PASS** (24/24 arquivos, 128/128 testes, incluindo `tokens-contract.test.ts` e `cards-page.test.tsx`)
  - `npm run test:integration`: **PASS** (11/11 arquivos, 51/51 testes contra PostgreSQL 16 com migration `0007_rapid_guardian.sql`)
  - `npm run build`: **PASS** (SSR Worker + Client bundle)
  - `npm run test:e2e`: **PASS** (155 passed, 1 skipped pré-existente, 0 failed em `iphone-390` `390×844` e `desktop-1920` `1920×1080`, incluindo `cr012-credit-card-visual-themes.spec.ts` com `axe-core` WCAG 2.1 AA nos 10 temas)
- **Parecer Independente (`AGT-QA-001`):** **Aprovado** (0 defeitos funcionais, visuais ou de acessibilidade).
