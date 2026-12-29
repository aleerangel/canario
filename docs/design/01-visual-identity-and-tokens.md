---
doc_id: DS-001
title: Identidade Visual Dark-First, Princípios de UX e Tokens Semânticos — Canário 1.0
status: approved
normative: true
owner_scope: design
depends_on:
  - GOV-001
  - GOV-004
  - PRD-001
  - PRD-003
  - PRD-004
  - AUD-002
last_updated: 2026-12-29
---

# Identidade Visual *Dark-First*, Princípios de UX e Tokens Semânticos (`DS-001`)

> **Estado do documento:** Especificação normativa aprovada (`approved`) consolidando a validação empírica do **Bloco 3** ([`GOV-004`](../governance/ux-and-design-system-protocol.md)) após aprovação do decisor humano. Todas as definições abaixo são **100% agnósticas de framework CSS, biblioteca de UI ou stack tecnológica**.

---

## 1. Princípios Inegociáveis de UX/UI (`DS-PRIN-001`)

Todo fluxo, tela e componente do Canário 1.0 deve ser auditável contra estes seis critérios obrigatórios:

1. **Clareza:** O usuário entende o estado atual sem interpretar ambiguidades. Proibido usar parágrafos explicativos ou prosa didática dentro de cards; dados devem se autoexplicar por hierarquia, rótulos curtos e visualização direta (ex.: curva de 60 dias).
2. **Eficiência:** Operações frequentes (confirmar pendência do dia, lançar despesa/entrada, registrar venda, reservar em caixinha) exigem o menor número possível de toques/cliques, sem encadeamento de modais (`AUD-UX-010`).
3. **Consistência:** Ações, cores semânticas, nomenclaturas e componentes semelhantes funcionam de forma idêntica em 100% das telas e viewports (Mobile iOS PWA e Desktop).
4. **Previsibilidade:** Nenhuma ação importante produz resultados inesperados. Antes de confirmar um pagamento/recebimento, o usuário vê explicitamente o verbo exato (`Pagar` vs. `Receber`), o valor e a conta afetada.
5. **Feedback:** Toda operação informa claramente se está **em andamento** (resposta visual imediata `≤ 50 ms`, `NFR-PERF-002`), **concluída** (o que foi alterado) ou **falhou** (confirmando que nenhum saldo foi corrompido + ação de tentar novamente).
6. **Prevenção de erros:** Evitar erros antes que precisem ser corrigidos — confirmação por clique/toque longo (*hold-to-delete*) com barra de progresso interna em exclusões destrutivas (`DS-COMP-001`), cancelamento seguro via `Escape` (`NFR-UX-001`), bloqueio de duplo clique (`BR-012`), validação inline por campo e bloqueio preventivo de saque acima do saldo livre em *Caixinha de Contas* (`BR-004`).

---

## 2. Direção Estética Aprovada: *Obsidiana, Cobalto de Ação & Esmeralda de Dados* (`DS-TOK-001`)

A identidade nasce **dark-first** (`NFR-UX-001`), combinando sobriedade tátil (superfícies unificadas por divisores *hairline* de `1px`, sem "caixas dentro de caixas") com **separação cromática estrita**:

- **Cor de Controle Interativo ≠ Cor de Dado Financeiro:** **Azul Cobalto** é reservado exclusivamente para controles clicáveis/navegação/foco; **Verde Esmeralda** é reservado exclusivamente para dinheiro positivo, saúde de fluxo e metas. Botões de pagar despesa **nunca** usam verde.
- **Ausência de modo de privacidade:** Ocultar valores foi removido intencionalmente (`NFR-UX-001`).

### 2.1 Superfícies, Bordas e Elevação (`DS-TOK-002`)

| Token Semântico | Valor Canônico | Contraste / Papel |
| :--- | :---: | :--- |
| `surface.canvas` | `#090A0D` | Fundo base do aplicativo (PWA `theme_color` / `background_color`). |
| `surface.chrome` | `rgba(15, 17, 22, 0.88)` | Barra inferior mobile e superfícies translúcidas (`backdrop-filter: blur(20px)`). |
| `surface.card` | `#14161B` | Superfície primária de cards, listas agrupadas e sidebar desktop. |
| `surface.subtle` | `#1C1F26` | Item ativo de navegação, *squircles* de ícone e realce interno sutil. |
| `surface.elevated` | `#252932` | Trilhos de progresso, botões operacionais de linha (`#242934`) e overlays/diálogos. |
| `surface.hero.liquidity` | Gradiente radial esmeralda `14%` + cobalto `6%` sobre `#14161B` | Iluminação atmosférica exclusiva do card hero *Livre para gastar*. |
| `border.hairline` | `rgba(255, 255, 255, 0.085)` | Divisores internos de lista/grade e contorno padrão de superfícies (`1px`). |
| `border.strong` | `rgba(255, 255, 255, 0.16)` | Contorno de inputs, botões secundários e controles interativos. |
| `highlight.specular` | `inset 0 1px 0 rgba(255, 255, 255, 0.08)` | Luz especular sutil de topo em cards e botões elevados. |

### 2.2 Texto e Contraste WCAG 2.1 AA/AAA (`DS-TOK-003`)

Todos os tokens de texto superam com folga o mínimo **WCAG 2.1 AA (`4.5:1`)** mesmo sobre `surface.subtle` (`#1C1F26`) e sob luz solar em iPhone (eliminando `AUD-UX-027`):

| Token Semântico | Valor Canônico | Contraste vs. `surface.card` | Uso Obrigatório |
| :--- | :---: | :---: | :--- |
| `text.primary` | `#FAFAFC` | `16.4:1` (AAA) | Valores monetários principais, títulos de tela/card e nomes de itens. |
| `text.secondary` | `#B2B7C4` | `7.6:1` (AAA) | Metadados (data, conta afetada), subtítulos e rótulos de KPIs. |
| `text.muted` | `#9399A8` | `5.3:1` (AA+) | Valores previstos complementares (`Prev.`), cabeçalhos de grupo e abas inativas. |
| `text.on-accent` | `#FFFFFF` | `5.17:1` (AA) | Rótulo/ícone sobre `accent.solid` (`DS-TOK-004`, negrito `≥ 600`; `hover` `6.70:1` AA+ e `active` `8.72:1` AAA). |

### 2.3 Acento Interativo e Semântica Financeira (`DS-TOK-004`)

| Token Semântico | Valor Canônico | Fundo Suave (`-soft`) | Uso Único Permitido (Consistência) |
| :--- | :---: | :---: | :--- |
| `accent.solid` | `#2563EB` (`hover` `#1D4ED8` / `active` `#1E40AF`) | — | Fundo sólido de botão global `+` (FAB), CTA primário e aba ativa sólida com texto/ícone `text.on-accent` (`5.17:1` AA). **Proibido em barras passivas de orçamento.** |
| `accent.interactive` | `#4C8DFF` | `rgba(76, 141, 255, 0.14)` | Ícones ativos de navegação, links de ação, bordas de foco/seleção e anel `focus-visible` sobre superfícies escuras (`5.65:1` sobre `#14161B` / `6.18:1` sobre `#090A0D` — AA+). **Proibido em barras passivas de orçamento e como fundo de texto `#FFFFFF`.** |
| `semantic.positive` | `#34D399` | `rgba(52, 211, 153, 0.13)` | Entradas (`+ R$`), taxa de economia, curva saudável de 60 dias, cobertura 100% (`Reservada`), reserva de emergência e barra de *Meta de aporte*. |
| `semantic.warning` | `#F5B027` | `rgba(245, 176, 39, 0.14)` | Pendência de hoje no ponto indicador, percentual de teto em atenção (`80%–99%`), reserva parcial, fiados a vencer e banner offline. |
| `semantic.danger` | `#FB7185` | `rgba(251, 113, 133, 0.14)` | Contas atrasadas, déficit projetado no *Livre para gastar*, teto estourado (`≥ 100%`), erros de operação e ações destrutivas. |
| `semantic.danger-fill` | `#BE123C` | — | Preenchimento sólido da barra de progresso interna em botões destrutivos *hold-to-delete* (`DS-COMP-001`), garantindo contraste `≥ 6.0:1` com texto `text.primary` (`#FAFAFC`) / `text.on-accent` (`#FFFFFF`). |
| `semantic.info` | `#93C5FD` | `rgba(147, 197, 253, 0.14)` | Badge `Reservada` em lançamentos de *Caixinha de Contas* e metadados de CDI/patrimônio. |
| `semantic.neutral-bar` | `#949DB2` | — | Cor padrão uniforme das barras de **Tetos de Despesas** de `0%` a `99%`. |

### 2.4 Regra Canônica de Barras de Progresso (`DS-TOK-005`)

- **Separação estrutural obrigatória:** **Tetos de Despesas** (limite a não exceder) e **Meta de Aporte / Dinheiro Guardado** (objetivo positivo a atingir) **nunca** compartilham a mesma lista; são separados por divisor *hairline* e seção própria.
- **Tetos de Despesas (Padrão Uniforme + Sinal no %):**
  - `0%` a `79%`: barra em `semantic.neutral-bar` (`#949DB2`) e percentual em `text.secondary`;
  - `80%` a `99%`: barra permanece em `semantic.neutral-bar` (`#949DB2`) e **apenas o percentual** acende em `semantic.warning` (`#F5B027`);
  - `≥ 100%`: barra (travada em 100% visual) e percentual acendem em `semantic.danger` (`#FB7185`).
- **Meta de Aporte / Caixinhas de Meta:** barra ou anel vetorial em `semantic.positive` (`#34D399`).

### 2.5 Paleta Curada de Cartões da *Wallet* — *Obsidiana + Glow de Marca* (`DS-TOK-008`)

Os cartões físicos da *Wallet* (`/painel` e `/carteira/cartoes`) consomem exclusivamente os **10 temas *dark-first*** abaixo, resolvidos automaticamente pelo nome do cartão (fallback `obsidian`) ou escolhidos manualmente pelo usuário. Cada tema combina um corpo escuro obsidiana (`145deg`), um *glow* radial primário vibrante no canto superior direito, um segundo *glow* suave (`16%–20%`) no canto inferior esquerdo, brilho especular sutil no topo (`highlight.specular`) e borda luminosa tingida na cor da marca.

| ID do Tema | Rótulo PT-BR | Base Obsidiana (`145deg`) | *Glow* Radial Primário (topo-dir.) + Borda | *Swatch* de Seleção | Contraste mín. `text.primary` / `text.secondary` |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `obsidian` | **Obsidiana** | `#1A1E27` → `#0E1015` | `rgba(148, 163, 184, 0.22)` · borda `rgba(148, 163, 184, 0.30)` | `#94A3B8` | `10.78:1` / `5.60:1` |
| `purple` | **Roxo** | `#191523` → `#0E0C14` | `rgba(168, 85, 247, 0.38)` · borda `rgba(168, 85, 247, 0.42)` | `#A855F7` | `10.28:1` / `5.34:1` |
| `orange` | **Laranja** | `#1E1714` → `#110D0B` | `rgba(249, 115, 22, 0.38)` · borda `rgba(249, 115, 22, 0.44)` | `#F97316` | `8.69:1` / `4.51:1` |
| `red` | **Vermelho** | `#1F1418` → `#110B0D` | `rgba(244, 63, 94, 0.36)` · borda `rgba(244, 63, 94, 0.42)` | `#F43F5E` | `10.48:1` / `5.44:1` |
| `blue` | **Azul** | `#131A26` → `#0B0E16` | `rgba(59, 130, 246, 0.38)` · borda `rgba(59, 130, 246, 0.42)` | `#3B82F6` | `9.57:1` / `4.97:1` |
| `navy` | **Marinho** | `#141827` → `#0B0D17` | `rgba(99, 102, 241, 0.34)` · borda `rgba(99, 102, 241, 0.40)` | `#6366F1` | `11.12:1` / `5.78:1` |
| `green` | **Verde** | `#121D1A` → `#0A110F` | `rgba(16, 185, 129, 0.34)` · borda `rgba(16, 185, 129, 0.40)` | `#10B981` | `8.77:1` / `4.55:1` |
| `teal` | **Petróleo** | `#121C1F` → `#0A1012` | `rgba(20, 184, 166, 0.34)` · borda `rgba(20, 184, 166, 0.40)` | `#14B8A6` | `8.71:1` / `4.53:1` |
| `gold` | **Dourado** | `#1D1A12` → `#100E0A` | `rgba(234, 179, 8, 0.28)` · borda `rgba(234, 179, 8, 0.42)` | `#EAB308` | `8.94:1` / `4.64:1` |
| `graphite` | **Titânio** | `#1D212B` → `#111319` | `rgba(203, 213, 225, 0.22)` · borda `rgba(203, 213, 225, 0.36)` | `#CBD5E1` | `8.70:1` / `4.52:1` |

- **Superfícies auxiliares sobre o cartão e garantia WCAG 2.1 AA (`≥ 4.5:1`):**
  - Mesmo no ponto mais iluminado do *glow* radial primário, todos os 10 temas mantêm contraste `≥ 8.69:1` (AAA) para `text.primary` (`#FAFAFC`) e `≥ 4.51:1` (AA/AA+) para `text.secondary` (`#B2B7C4`);
  - Alertas semânticos exibidos sobre o cartão (`Falta reservar` em `semantic.warning` `#F5B027` e limite disponível negativo em `semantic.danger` `#FB7185`) usam **pílula escura discreta (`rgba(9, 10, 13, 0.56)`)**, assegurando contraste `≥ 8.14:1` (AAA) para `semantic.warning` e `≥ 5.71:1` (AA+) para `semantic.danger` em 100% dos temas;
  - Badges de status/cobertura sobre a superfície do cartão (`Aberta`, `Fechada`, `Parcial`, `Paga`, `Reservada`, `X% reservada`) utilizam superfície escura translúcida dedicada de cartão preservando contraste `≥ 4.5:1`.

---

## 3. Tipografia, Números Tabulares e Iconografia (`DS-TOK-006`)

- **Família tipográfica:** Pilha sans-serif geométrica-neogrotesca de alta legibilidade em tela escura (`Inter`, `-apple-system`, `SF Pro Display`, `Segoe UI`, `system-ui`, `sans-serif`).
- **Números tabulares obrigatórios (`tabular-nums`):** Todo valor monetário, percentual, taxa CDI e data usa `font-variant-numeric: tabular-nums lining-nums`.
- **Proibição absoluta de truncar valores monetários:** É **proibido** aplicar `text-overflow: ellipsis` ou cortar dígitos de qualquer quantia financeira; o layout deve adaptar colunas (ex.: grade 2 colunas + linha ampla em `390px`) para preservar 100% dos dígitos legíveis.
- **Escala tipográfica (mínimo absoluto `12px` — zero `9px`/`10px`/`11px`):**
  - `type.hero`: `36px` (mobile) / `42px` (desktop), peso `750`, *tracking* `-0.038em` (*Livre para gastar*);
  - `type.card-kpi`: `16px–20px`, peso `700–750`, *tracking* `-0.02em` (totais do mês e fatura ativa na *wallet*);
  - `type.section`: `15px–17px`, peso `700`, *tracking* `-0.015em` (títulos de página e seção);
  - `type.body`: `13.5px–14px`, peso `500–600` (linhas de extrato, pendências e caixinhas);
  - `type.meta`: `12px`, peso `500–600` (datas, contas, previstos, badges e navegação inferior).
- **Iconografia:** 100% ícones vetoriais SVG com traço uniforme `1.8px` (`linecap: round`, `linejoin: round`), em `16px–20px`. Proibido o uso de emojis ou glifos Unicode como ícones de interface.

---

## 4. Espaçamento, Raios, Movimento e *Safe Areas* (`DS-TOK-007`)

- **Base espacial:** Grade de `4px` (`4`, `8`, `12`, `16`, `20`, `24`, `32`). Margem lateral de tela: `16px–18px` em Mobile (`390px`) e `28px–32px` em Desktop.
- **Raios (*Border Radius*):** `20px` em superfícies/cards principais, `18px` nos cartões físicos da *Wallet*, `14px` no FAB `+`, `10px–11px` em controles segmentados/*squircles*, `8px` em botões de linha, `6px` em micro-badges e `999px` em pílulas de topo.
- **Alvos de toque e *Safe Areas* iOS (`NFR-PLAT-001`):** Controles interativos mobile respeitam área mínima de toque `≥ 44×44px` (ou espaçamento equivalente sem risco de toque acidental); topo e barra inferior aplicam explicitamente `env(safe-area-inset-top)` e `env(safe-area-inset-bottom)` (eliminando `AUD-UX-017`).
- **Movimento e resposta:** Resposta tátil/visual imediata em `≤ 50 ms` (`scale(0.96)` + estado de carregamento, `NFR-PERF-002`); transições de expansão/recolhimento (*Card do Dia*, *Wallet*) em `160–180 ms` (`cubic-bezier(0.2, 0.8, 0.2, 1)`), respeitando `prefers-reduced-motion: reduce`.
