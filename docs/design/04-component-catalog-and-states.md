---
doc_id: DS-002
title: Catálogo de Componentes Base, Estados de Interação e Acessibilidade — Canário 1.0
status: approved
normative: true
owner_scope: design
depends_on:
  - GOV-001
  - GOV-004
  - PRD-002
  - PRD-003
  - PRD-004
  - DS-001
  - UX-001
  - UX-002
  - AUD-002
last_updated: 2026-12-29
---

# Catálogo de Componentes Base, Estados de Interação e Acessibilidade (`DS-002`)

> **Estado do documento:** Especificação normativa aprovada (`approved`) consolidando o **Movimento 4** de [`GOV-004`](../governance/ux-and-design-system-protocol.md) após aprovação final do decisor humano. Define contratos visuais, semânticos e comportamentais **100% agnósticos de framework CSS, biblioteca de UI ou stack tecnológica**, vinculantes para os Blocos 4, 5 e 6.

---

## 1. Catálogo de Componentes Base (`DS-COMP-*`)

Todos os componentes consomem exclusivamente os tokens definidos em [`DS-001`](./01-visual-identity-and-tokens.md) e respeitam os 6 princípios de `DS-PRIN-001`.

### `DS-COMP-001` — Botões e Controles de Ação
| Variante | Tokens Aplicados | Uso Exclusivo |
| :--- | :--- | :--- |
| **Primário** | Fundo `accent.solid`, texto `text.on-accent` (`≥ 600`, `DS-TOK-003/004`), raio `10px–11px` | CTA principal de formulário/diálogo (`Confirmar`, `Salvar`, `Quitar lote`). Máximo 1 por superfície visível. |
| **Operacional de Linha** | Fundo `surface.elevated`, borda `border.strong`, texto `text.primary`, raio `8px` | Ações diretas em listas/pendências com verbo explícito (**`Pagar`**, **`Receber`**, **`Amortizar`**, **`Bater saldo`**). **Proibido usar `semantic.positive` em botão de pagar.** |
| **Secundário / Fantasma** | Fundo transparente ou `surface.subtle`, borda `border.strong` (ou sem borda), texto `text.secondary` | Ações de apoio (`Cancelar`, `Selecionar`, `Ver faturas`, `+ Recorrência`, `+ Observação`). |
| **Destrutivo** | Fundo `semantic.danger-soft` com preenchimento de progresso `semantic.danger-fill` (da esquerda para a direita) e texto contrastado `≥ 4.5:1` (`text.primary` durante `holding`/`submitting`) | Exclusão destrutiva, estorno e arquivamento irreversível exigem o padrão obrigatório ***Hold-to-Delete*** (`1000 ms`); ações destrutivas reversíveis de sessão (ex.: `Sair da conta`) usam clique simples. |
| **FAB Global `+`** | Fundo `accent.solid`, ícone vetorial `+` em `text.on-accent` (`DS-TOK-003/004`), raio `14px`, área `≥ 44×44px` | Atalho global central da barra inferior mobile e botão fixo de ação rápida no desktop (`UX-IA-003`). |

- **Estados obrigatórios:**
  1. `default` → leitura nítida (`≥ 4.5:1`);
  2. `hover` (desktop) → realce sutil de luminosidade/borda sem deslocamento de layout;
  3. `active` → resposta tátil imediata em **`≤ 50 ms`** (`scale(0.96)`, `NFR-PERF-002`);
  4. `holding` (exclusivo de botões destrutivos *hold-to-delete*) → resposta visual imediata em **`≤ 50 ms`**, avanço contínuo da barra interna da esquerda para a direita de `0%` a `100%` durante `1000 ms`, cancelamento sem efeito colateral ao soltar `< 100%` (ou sair do botão / `pointercancel` / `Escape` / `blur`) e disparo único com transição imediata para `submitting` ao atingir `100%`;
  5. `focus-visible` → anel externo de `2px` em `accent.interactive` com offset `2px`;
  6. `submitting` → rótulo explícito de progresso (ex.: `Salvando…`) + indicador de carregamento + **trava imediata contra duplo clique/toque** (`disabled`/`aria-busy="true"`, `BR-012`);
  7. `disabled` → opacidade reduzida preservando legibilidade mínima, sem disparar eventos.

### `DS-COMP-002` — Inputs Monetários e Campos de Formulário
- **Input Monetário (`R$` — Entrada por Centavos / Separador Decimal Fixo):**
  - Alinhamento claro com prefixo `R$`, dígitos em `tabular-nums lining-nums` (`DS-TOK-006`) e teclado puramente numérico em mobile (`inputmode="numeric"`);
  - **Separador decimal fixo obrigatório em 100% dos campos monetários do app** (lançamentos, transferências, reservas, bater saldo, rendimentos, tetos/metas, vendas e amortizações): os dígitos entram da direita para a esquerda diretamente em centavos sem necessidade de digitar vírgula ou ponto (ex.: digitar `1` → `0,01`, `10` → `0,10`, `100` → `1,00`, `125050` → `1.250,50`), com *backspace* removendo o último dígito e suporte a colar valor formatado;
  - Precisão exata em centavos inteiros sem erro de ponto flutuante na captura (`BR-001`), bloqueando valores `≤ 0` onde inválido.
- **Campos Padrão (Texto, Data, Seletor, Busca):**
  - Fundo `surface.subtle`, borda `1px` em `border.strong`, raio `10px`, altura mínima `44px` em mobile (`DS-TOK-007`), foco em `accent.interactive`;
  - Todo campo possui `<label>` semanticamente associado (proibido depender apenas de `placeholder`, `NFR-UX-001`).
- **Validação Inline e Expansão Sob Demanda:**
  - Erros aparecem imediatamente abaixo do campo afetado em `semantic.danger` com instrução acionável (ex.: bloqueio de saque acima do saldo livre em *Caixinha de Contas* com atalho direto para **desreservar** `BR-004`, ou saldo bancário inferior ao saldo no app em *Lançar rendimento* `BR-009`);
  - Campos secundários no lançamento único (**`+ Recorrência`** e **`+ Observação`**) iniciam recolhidos sob demanda (`UX-SCR-002`).

### `DS-COMP-003` — Controles de Seleção, Filtros e Ações em Lote
- **Controle Segmentado (*Segmented Control*):** Superfície `surface.subtle`, item ativo em `surface.elevated` ou `accent.interactive-soft` com texto `text.primary` (`Todos | Pessoal | Comercial`, `Despesa | Entrada | Estorno | Transferência`, `6m | 12m`).
- **Pílulas de Filtro e Seletor Mensal:** Raio `999px`, altura `≥ 36px` (área de toque `≥ 44px`), estado ativo destacado em `accent.interactive-soft` + borda `accent.interactive`.
- **Checkbox de Seleção Múltipla + Barra Fixa de Lote (`UX-IA-003`):** Habilitados em `/extrato` e no *Radar de Vencimentos*; ao selecionar `≥ 1` pendência, fixa barra flutuante acima da barra inferior (mobile) ou rodapé da lista (desktop) exibindo contagem, soma total em `tabular-nums` e ações **`Reservar`** e **`Quitar lote`**.

### `DS-COMP-004` — Superfícies, Listas *Hairline* e Badges Semânticos
- **Card Unificado:** Fundo `surface.card`, borda `1px` em `border.hairline`, raio `20px` e `highlight.specular`. Proibido aninhar cards dentro de cards; subdivisões internas usam apenas divisores *hairline* de `1px`.
- **Linha de Lista *Hairline* Limpa:** Ícone vetorial SVG (`16px–20px`, traço `1.8px`) em *squircle* `surface.subtle` + título (`type.body`) + metadados (`type.meta` com data, conta afetada e categoria) + valor `tabular-nums` sem truncamento (`DS-TOK-006`). Em listas de Extrato, Carteira, Planejar e Comercial, evitar botões repetidos por linha — clicar no item abre suas ações contextuais; itens pendentes ou fiados em aberto usam barra lateral de `3px` + fundo suave + badge alinhado sob o valor (`Atrasada`/`Vencido` em coral, `Pendente`/`Em aberto` em âmbar, `Reservada` em azul-info).
- **Badges de Exceção e Cobertura:** Raio `6px`, `type.meta` (`12px`, peso `600`). Aplicados **apenas** quando agregam estado crítico:
  - `Atrasada` / `Vencido` / `Déficit`: `semantic.danger` sobre `semantic.danger-soft`;
  - `Hoje` / `X% reservada` / `Pendente`: `semantic.warning` sobre `semantic.warning-soft`;
  - `Reservada` / `Estorno`: `semantic.info` sobre `semantic.info-soft`;
  - `Coberta` / `Meta atingida`: `semantic.positive` sobre `semantic.positive-soft`.

### `DS-COMP-005` — Barras de Progresso, Anéis e Visualizações de Dados
- **Barra de Teto de Despesa (`DS-TOK-005`):** Trilho em `surface.elevated` (`6px–8px`, raio `999px`). Preenchimento em `semantic.neutral-bar` (`#949DB2`) de `0%` a `99%` (com apenas o percentual em `semantic.warning` entre `80%` e `99%`); barra travada em `100%` e percentual em `semantic.danger` quando `≥ 100%`. **Proibido usar `accent.*` em barras passivas.**
- **Barra / Anel de Meta de Aporte e Caixinhas:** Preenchimento exclusivamente em `semantic.positive`, sempre em seção separada dos tetos por divisor *hairline*.
- **Curva de Projeção 60 Dias (*Livre para gastar*):** Linha vetorial SVG contínua em `semantic.positive` (ou `semantic.danger` abaixo da linha tracejada de zero quando há déficit), com marcador explícito no ponto de vale mínimo (`BR-005`). Zero prosa explicativa no card.
- **Gráfico de Evolução (`6m | 12m`):** Séries claras para Entradas (`semantic.positive`), Despesas (`semantic.neutral-bar` / `semantic.danger` no déficit) e Balanço, com tooltip acessível por toque ou teclado.

### `DS-COMP-006` — Componentes de Domínio do Canário 1.0
- **Card Retrátil de Pendências (`REQ-016`):** Banner/card no topo de `/painel` visível apenas com pendências `due_date <= hoje`. Cabeçalho clicável (`aria-expanded`) com título **`N pendências`** e subtítulo **`M atrasada(s)`** (oculto quando zero atrasadas), transição `160–180 ms` e linhas com verbo explícito (`Pagar` / `Receber`) e conta afetada.
- ***Wallet* de Cartões (`REQ-003`, `BR-013`, `DS-TOK-008`):** Pilha física sobreposta sem caixa *wrapper*, raio `18px`, com cartões recolhidos acima e o **cartão em destaque (próximo vencimento / selecionado) aberto na posição mais inferior** da pilha. Cada cartão consome exclusivamente um dos 10 temas canônicos *dark-first* de `DS-001` (`DS-TOK-008`), resolvido automaticamente pelo nome (fallback `obsidian`) ou sobrescrito manualmente pelo usuário — **proibido gerar cores por *hash* aleatório de UUID ou gradientes inline**. Badges de status/reserva sobre o cartão usam superfície escura translúcida dedicada e alertas semânticos (`Falta reservar` e limite negativo) usam pílula escura discreta (`rgba(9, 10, 13, 0.56)`), preservando contraste `≥ 4.5:1` em todos os temas. Cartão ativo expande limite disponível, barra de uso e estado da fatura; cartões recolhidos mantêm nome, vencimento e valor total sempre visíveis e sem truncamento.
- **Deck *Wrapped* (`REQ-013`):** Sequência de 4 cards imersivos com barra de progresso segmentada no topo e navegação por toque/setas de teclado (`Anterior` / `Próximo`).

### `DS-COMP-007` — Diálogos, Folhas (*Bottom Sheet*), *Popovers* e Exclusões Seguras
- **Adaptação Única Responsiva e Encaixe Mobile:** O mesmo conteúdo e as mesmas validações renderizam como *bottom sheet* com `safe-area-inset-bottom` no Mobile (`390px`) e diálogo centralizado (ou *popover* no menu `+`) no Desktop (`≥ 1024px`). **Proibido manter formulários ou modais duplicados (`AUD-UX-008/009`).** Todos os diálogos e formulários mobile devem aplicar contenção horizontal estrita (`overflow-x: hidden`, colunas `minmax(0, 1fr)`, `min-width: 0` em inputs/selects e foco inicial com `preventScroll: true`), além de ocultar barras de rolagem nativas permanentes em mobile para impedir deslocamento lateral ou efeito de zoom indesejado.
- **Proibição de Empilhamento de Modais (`AUD-UX-010`):** Fluxos como criação de cliente durante nova venda ou distribuição de salário acontecem inline ou em etapas sequenciais na mesma folha — nunca empilhando 2+ overlays.
- **Semântica e Cancelamento Seguro (`NFR-UX-001`, `AUD-UX-018`):** Todo overlay aplica `role="dialog"`, `aria-modal="true"`, título associado (`aria-labelledby`), *focus trap* e retorno de foco ao controle disparador. Pressionar `Escape` ou clicar no *backdrop* **sempre cancela sem efeitos colaterais** (inclusive interrompendo um *hold* em andamento); nos diálogos e blocos de confirmação de exclusão (simples ou com escolha de escopo como `Excluir só esta parcela` / `Excluir todas as parcelas`), o botão final que dispara a exclusão adota o contrato *hold-to-delete* de `DS-COMP-001`.

### `DS-COMP-008` — Feedback, Estados Transversais e Navegação
- **Banner Offline PWA (`NFR-PLAT-002`):** Faixa fixa não bloqueante em `semantic.warning-soft` com texto `semantic.warning` informando `Offline · Última sinc. há X min` e `N na fila segura` (quando houver escritas pendentes).
- **Toast de Feedback (`NFR-PERF-002`):** Aviso rápido e não bloqueante exibido no topo da tela (`role="status"` / `aria-live="polite"` para confirmações como `<Item> pago na conta <Conta> · R$ X`; `role="alert"` para erros confirmando que nenhum saldo foi alterado + botão `Tentar novamente`), com **fechamento automático** (~3 s em confirmações) e **barra regressiva de tempo na borda inferior** indicando visualmente quanto falta até desaparecer (sem animação agressiva sob `prefers-reduced-motion`).
- ***Skeletons* e Estado Vazio:** *Skeletons* respeitam a altura/grade exata da tela em `≤ 100 ms`; estados vazios exibem ícone SVG, título curto e 1 CTA primário.
- **Navegação (`UX-IA-002`):** Barra inferior mobile em `surface.chrome` (`backdrop-filter: blur(20px)`) com `env(safe-area-inset-bottom)`; Sidebar desktop `232px` em `surface.card` com altura total `≤ 680px` sem rolagem interna.

---

## 2. Contrato de Acessibilidade e Teclado (`DS-A11Y-001`)

1. **Contraste WCAG 2.1 AA Mínimo:** Todos os textos e valores numéricos respeitam `≥ 4.5:1` (`DS-TOK-003`) e elementos gráficos/bordas interativas `≥ 3:1`, inclusive sob luz solar em iPhone, sobre a barra interna de *hold-to-delete* durante todo o preenchimento (`0%` a `100%`) e sobre **todos os 10 temas de cartão da *Wallet* (`DS-TOK-008`)** (incluindo badges, `semantic.warning` e `semantic.danger`).
2. **Legibilidade Numérica Absoluta:** Tipografia mínima `12px` (zero `9px–11px`), `tabular-nums` em 100% dos valores e **proibição estrita de `text-overflow: ellipsis` em quantias monetárias**.
3. **Teclado e Foco Visível:** 100% das ações são operáveis via teclado (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`, setas em controles segmentados, *Wrapped* e seletor de aparência de cartões) com anel `focus-visible` nítido em `accent.interactive`. O seletor de aparência de cartões implementa `role="radiogroup"` (`aria-label="Aparência"`) com opções `role="radio"`, `aria-checked`, `aria-label` descritivo em Português e alvos de toque `≥ 44×44px`. Botões *hold-to-delete* são acionados mantendo `Enter` ou `Space` pressionados (ignorando eventos `repeat`), com cancelamento imediato ao soltar antes de `100%`, ao pressionar `Escape` ou ao perder o foco (`blur`).
4. **Alvos de Toque e Movimento Reduzido:** Alvos interativos mobile `≥ 44×44px` e desativação automática de transições não essenciais quando `prefers-reduced-motion: reduce` estiver ativo — em botões *hold-to-delete*, o temporizador de confirmação de `1000 ms` **não** é encurtado para `0.01ms`, sendo preservado via controle em JavaScript com feedback visual de progresso sem animação agressiva.
5. **Iconografia Acessível:** 100% SVG vetorial (zero emojis como ícones de UI); ícones decorativos usam `aria-hidden="true"` e botões somente-ícone exigem `aria-label` descritivo.

---

## 3. Regras contra Improvisação Visual (`DS-GOV-001`)

Para preservar a prioridade nº 1 do Canário 1.0 durante os Blocos 4, 5 e 6, é **estritamente proibido** a qualquer agente de arquitetura ou implementação:

1. Criar cores hexadecimais avulsas, gradientes inline, tokens paralelos ou modos de privacidade (ocultar valores) fora de `DS-001` / `src/web/styles/tokens.css` — regra que inclui integralmente os tokens de temas de cartão (`DS-TOK-008`);
2. Usar `semantic.positive` (verde) em botões de pagar despesa ou `accent.*` (azul cobalto) em barras passivas de orçamento;
3. Duplicar fluxos/formulários entre Mobile e Desktop ou ocultar rotas em estado local sem URL canônica (`UX-IA-001`);
4. Entregar qualquer tela ou mutação sem os 6 estados transversais (`UX-SCR-000`), sem feedback `≤ 50 ms` ou sem trava de duplo clique (`NFR-PERF-002`);
5. Introduzir componentes de módulos descartados (`PRD-001`: tags livres, estoque, WhatsApp, Pix, clube, onboarding de 7 segmentos);
6. Exibir textos didáticos redundantes (ex.: *"Digite apenas números..."*) ou códigos internos de especificação (`BR-*`, `REQ-*`, `AUD-*`) na interface do usuário final.
