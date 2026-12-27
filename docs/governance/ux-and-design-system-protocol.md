---
doc_id: GOV-004
title: Protocolo de Identidade Visual, UX, Design System e Papel AGT-DES-001
status: approved
normative: true
owner_scope: governance
depends_on:
  - GOV-001
  - ADR-001
  - ADR-002
  - PRD-001
  - PRD-002
  - PRD-003
  - PRD-004
  - AUD-002
last_updated: 2026-12-26
---

# Protocolo de Identidade Visual, UX e Design System (`GOV-004`)

Este documento estrutura a execução do **Bloco 3 — Identidade Visual, UX e Design System** (prioridade nº 1 do Canário 1.0) e especifica o segundo especialista da **Onda 2**: `AGT-DES-001` (*Product Designer: Identidade Visual, UX e Design System*).

---

## 1. Premissas-Semente Visuais e Pauta Obrigatória (`GOV-DES-001`)

O trabalho de design parte das seguintes decisões já aprovadas pelo decisor humano (não reabrir sem solicitação explícita):

1. **Tema *Dark-first*:** A experiência visual do Canário 1.0 nasce projetada primariamente para **modo escuro**, garantindo alta legibilidade numérica e contraste mínimo **WCAG 2.1 AA** inclusive sob luz externa em uso mobile (`NFR-UX-001`).
2. **Exploração criativa totalmente livre:** `AGT-DES-001` **não** está preso à paleta legada nem a referências literais de cor da marca "Canário"; deve propor direções estéticas modernas e genuinamente distintas (inspiradas na clareza e sofisticação de produtos como Monarch, Copilot e ecossistema Apple).
3. **Preferências de produto já fechadas em `PRD-001`/`003`/`004`:**
   - Web + PWA responsivo com fluxo único (sem telas/modais duplicados entre Mobile e Desktop) e foco prioritário em **iPhone (iOS Tela de Início + *safe areas*)** e **Desktop** (`NFR-PLAT-001`);
   - **Card retrátil prioritário no topo** para pendências do dia e atrasadas (`REQ-016`);
   - **Cartões de crédito em formato *wallet*** ordenados pelo próximo vencimento (`REQ-003`);
   - **Retrospectiva Mensal em formato *Wrapped*** (`REQ-013`);
   - **Sem modo de privacidade** (ocultar valores removido intencionalmente, `NFR-UX-001`);
   - **Feedback visual imediato (≤ 50 ms) + bloqueio de duplo clique** (`NFR-PERF-002`) e **sinalização explícita de modo offline / fila de sincronização** (`NFR-PLAT-002`).
4. **Pauta herdada do *Exit Gate* do Bloco 2 (fechamento obrigatório em `UX-001`/`UX-002`):**
   - Deixar visual e estruturalmente explícito no Dashboard quais blocos respondem ao filtro de escopo (`Todos | Pessoal | Comercial`) e quais permanecem globais da carteira (*Livre para Gastar* e *Wallet de Cartões*);
   - Fechar o catálogo exato de ações do **atalho global de ações rápidas** (`PRD-001`);
   - Definir explicitamente na UX se o **Radar de Vencimentos** também oferecerá seleção múltipla / ações em lote além do Extrato (`REQ-009`).

---

## 2. Método: Laboratório Visual Empírico + 4 Movimentos (`GOV-DES-002`)

Usabilidade e estética **não podem ser decididas apenas por tabelas de texto**. `AGT-DES-001` deve conduzir o Bloco 3 na branch `design/ux-and-design-system` em **quatro movimentos iterativos**, validando visualmente cada decisão com **protótipos interativos HTML/CSS/JS standalone descartáveis** (testáveis no navegador em largura **iPhone 390px** e **Desktop**):

1. **Movimento 1 — Exploração Estética Livre e Prova Visual (2–3 Direções):**
   - Pesquisar referências contemporâneas de apps financeiros *dark-first* (`search_web`) e apresentar **2 a 3 direções visuais genuinamente distintas** em um **Laboratório Visual Interativo** (HTML/CSS standalone) usando dados realistas do Canário (*Livre para Gastar*, Card do Dia, Caixinhas e *Wallet* de Cartões).
   - O decisor humano escolhe ou combina elementos visualmente no navegador antes de congelar a direção.
2. **Movimento 2 — Arquitetura da Informação, Navegação Única e Jornadas (`UX-001`):**
   - Definir o mapa único de rotas/URLs (eliminando 100% das divergências Desktop vs. Mobile listadas como referência negativa em `AUD-002`), navegação iOS PWA + Desktop, catálogo de ações rápidas, escopo do filtro no Dashboard e o desenho de baixo atrito das jornadas críticas (`PRD-001` Narrativas 1 a 5).
3. **Movimento 3 — Prototipação Interativa Tela a Tela e Especificação (`UX-002`):**
   - Produzir **1 protótipo HTML/CSS/JS interativo dedicado por tela/módulo** (nunca um protótipo monolítico "com tudo junto"), validando e aprovando **uma tela de cada vez** em Mobile 390px + Desktop: Dashboard + Card do Dia + *Livre para Gastar*, Extrato + Fluxo Único de Lançamento, Contas/Caixinhas/Patrimônio/CDI, Cartões *Wallet*/Faturas, Recorrências/Categorias/Tetos, Comercial/Fiados e Retrospectiva *Wrapped*/Notificações/Configurações.
   - Validar estados completos em cada tela (normal, carregando, vazio, erro, offline/sincronização, feedback ≤ 50 ms e prevenção destrutiva segura) e consolidar em `UX-002`.
4. **Movimento 4 — Congelamento do Design System Agnóstico de Stack (`DS-001` e `DS-002`):**
   - Consolidar tokens semânticos, tipografia (com `tabular-nums` para valores monetários), escalas e contraste WCAG 2.1 AA em `DS-001`, e o catálogo verificável de componentes base (`DS-COMP-*`) e regras de acessibilidade em `DS-002`.

### Regra de Referências Visuais Aprovadas (`docs/design/prototypes/`)
- Rascunhos exploratórios e direções visuais não escolhidas (Movimento 1) permanecem descartáveis no diretório de *scratch* da sessão e **não** entram no repositório.
- Os **protótipos finais aprovados de cada tela do Movimento 3** devem ser versionados em **`docs/design/prototypes/`** (ex.: `01-dashboard.html`, `02-extract.html`, ...) e referenciados em `UX-002` como **Referências Visuais Aprovadas (*Golden Visual References*)**, obedecendo duas salvaguardas:
  1. **Fidelidade visual máxima, implementação limpa:** o front-end (Bloco 5+) deve replicar com fidelidade visual e interativa os protótipos aprovados, porém construído de forma limpa usando a arquitetura, componentização e stack escolhidas no Bloco 4 (proibido copiar HTML/JS monolítico ou dados mockados do protótipo como código de produção).
  2. **Hierarquia normativa:** os documentos em `docs/design/` permanecem **100% agnósticos de stack**; em caso de divergência pontual entre um protótipo HTML e um documento normativo (`PRD-*`, `DS-*`, `UX-*`), **os documentos normativos prevalecem**.

---

## 3. Artefatos Modulares de Saída e *Exit Gate* do Bloco 3 (`GOV-DES-003`)

`AGT-DES-001` produz quatro documentos modulares (~150–250 linhas cada) em `docs/design/` na branch `design/ux-and-design-system`:

| `doc_id` | Caminho | Conteúdo Obrigatório |
| :--- | :--- | :--- |
| `DS-001` | `docs/design/01-visual-identity-and-tokens.md` | Direção estética *dark-first*, paleta semântica, tipografia (`tabular-nums`), escalas de espaçamento/raios/elevação, movimento/micro-interações e metas de contraste WCAG 2.1 AA (`DS-TOK-*`). |
| `UX-001` | `docs/design/02-information-architecture-and-flows.md` | Mapa único de rotas/URLs, navegação Mobile iOS PWA (*safe areas*) e Desktop, catálogo de ações rápidas, escopo de filtros e jornadas de tarefa (`UX-FLOW-*`). |
| `UX-002` | `docs/design/03-screens-and-interaction-specs.md` | Anatomia e estados verificáveis de cada tela principal (vazio, carregamento, erro, offline, sucesso, feedback ≤ 50 ms, bloqueio de duplo clique, card retrátil, *wallet* e *Wrapped*, `UX-SCR-*`). |
| `DS-002` | `docs/design/04-component-catalog-and-states.md` | Catálogo verificável de componentes base (`DS-COMP-*`), estados de interação, inputs monetários, diálogos acessíveis (`Escape` seguro, `focus-visible`, labels semânticos) e regras contra improvisação visual. |

### *Exit Gate* do Bloco 3 (para liberação do Bloco 4 — Arquitetura e Stack)

1. `DS-001`, `UX-001`, `UX-002` e `DS-002` validados empiricamente via protótipos interativos (Mobile 390px + Desktop), aprovados pelo decisor humano (`status: approved`), registrados em `docs/INDEX.md` (atualizando Bloco 3 para `completed`) e aprovados por `python3 scripts/validate-docs.py --strict-approved` + revisão do subagente `doc-guardian` (`AGT-GOV-001`).
2. Cobertura integral dos 16 requisitos funcionais (`REQ-001` a `REQ-016`), das 3 pautas herdadas do Bloco 2 e dos requisitos de acessibilidade/offline/fluidez (`NFR-PERF-002`, `NFR-PLAT-001/002`, `NFR-UX-001`).
3. Zero prescrição prematura de framework CSS, biblioteca de UI ou backend nos documentos normativos, e inclusão no PR apenas dos protótipos finais aprovados das telas em `docs/design/prototypes/` (sem rascunhos descartados).
