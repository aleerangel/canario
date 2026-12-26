---
doc_id: UX-002
title: Especificação de Telas, Anatomia e Estados de Interação — Canário 1.0
status: approved
normative: true
owner_scope: design
depends_on:
  - GOV-001
  - GOV-004
  - PRD-001
  - PRD-002
  - PRD-003
  - PRD-004
  - DS-001
  - UX-001
last_updated: 2026-12-26
---

# Especificação de Telas, Anatomia e Estados de Interação (`UX-002`)

> **Estado do documento:** Especificação normativa aprovada (`approved`) consolidando a validação empírica do **Movimento 3** de [`GOV-004`](../governance/ux-and-design-system-protocol.md) após aprovação final do decisor humano no protótipo clicável em `iPhone 390px` e `Desktop 1280px`. Especificação **100% agnóstica de stack tecnológica**.

---

## 1. Contrato Transversal de Estados de Tela (`UX-SCR-000`)

Toda tela autenticada do Canário 1.0 implementa obrigatoriamente os 6 estados abaixo, respeitando [`DS-PRIN-001`](./01-visual-identity-and-tokens.md) e `NFR-PERF-001/002`:

1. **Carregamento (`loading`):** Transição imediata (`≤ 100 ms`) com *skeletons* proporcionais à anatomia real da tela (sem congelar a tela anterior e sem tela em branco, eliminando `AUD-UX-019/020`).
2. **Vazio (`empty`):** Superfície limpa centralizada com ícone vetorial da marca, título objetivo (sem prosa longa) e 1 CTA primário direto para criar o primeiro registro daquela área.
3. **Erro (`error`):** Mensagem clara confirmando que **nenhum saldo foi alterado**, acompanhada de botão explícito **`Tentar novamente`** (eliminando falhas silenciosas).
4. **Offline PWA (`offline`, `NFR-PLAT-002`):** Banner persistente em `semantic.warning` no topo da área rolável exibindo **`Offline · Última sinc. há X min`** e contador de ações pendentes na fila segura (`N na fila segura`). Leitura em cache e enfileiramento de escritas essenciais continuam operacionais.
5. **Em andamento (`submitting`, `NFR-PERF-002`):** Feedback visual síncrono em **`≤ 50 ms`** no controle acionado (`Salvando…` + trava contra duplo toque/clique + faixa de status), protegido no servidor por chave de idempotência (`BR-012`).
6. **Concluído (`success`):** Faixa de feedback informando exatamente o que mudou (item, conta afetada e valor) com atualização imediata dos totais afetados.

---

## 2. Anatomia Verificável das Telas Principais (`UX-SCR-*`)

### `UX-SCR-001` — Painel Principal (`/painel`)
- **Cabeçalho estável:** Seletor mensal (`Mês AAAA`), pílula da Retrospectiva do mês anterior (`/retrospectiva`), atalho comercial em Mobile (quando ativo) e sino global de notificações com ponto indicador de não lidas (`/notificacoes`). Zero ícone de privacidade (`NFR-UX-001`).
- **Topo prioritário — Card Retrátil do Dia (`REQ-016`):** Exibido somente quando houver pendências com `due_date <= hoje` (`America/Sao_Paulo`). Título com contagem exata por status (`X hoje · Y atrasada`). Cada linha exibe ícone vetorial em *squircle*, título, badge apenas para exceções (`Atrasada` ou `Reservada`), data + **conta afetada**, valor tabular e botão operacional discreto com verbo explícito (**`Pagar`** ou **`Receber`**).
- **Layout responsivo único:** 1 coluna em `390px`; 2 colunas assimétricas (`1.32fr : 1fr`) em Desktop (`≥ 1024px`).
- **Coluna Principal:**
  1. **Card *Livre para gastar* (Global da Carteira, `REQ-004`, `BR-005`):** Rótulo + badge `Próx. 60 dias` (ou `Déficit -R$ X · DD/Mês` em `semantic.danger`), valor heroico (`type.hero`), curva SVG da projeção de 60 dias com ponto no vale mínimo e rodapé de dois números exatos (`Operacional` e `A vencer`) que fecham ao centavo. Zero parágrafos explicativos (`DS-PRIN-001`).
  2. **Zona Filtrada por Escopo (`Todos | Pessoal | Comercial`, `UX-IA-003`):**
     - **Resumo Mensal (`REQ-003`):** Grade *hairline* sem sub-caixas (2 colunas `Entradas | Despesas` + linha ampla `Balanço realizado | Economia` em `390px`; 3 colunas em Desktop), com `Consolidado` em destaque e `Prev.` em `text.muted`. Proibido truncar dígitos monetários (`DS-TOK-006`).
     - **Tetos de Despesas (`REQ-011`):** Bloco dedicado aplicando o **Padrão 2 (`DS-TOK-005`)** — barras uniformes `#949DB2`, percentual em `semantic.warning` (`80%–99%`) e barra+percentual em `semantic.danger` (`≥ 100%`).
     - **Meta de Aporte (`REQ-011`):** Bloco separado por divisor *hairline* com barra em `semantic.positive` (oculto no escopo exclusivamente *Comercial*).
     - **Evolução Mensal (`REQ-003`):** Alternância `6m | 12m` exibindo Entradas, Despesas e Balanço sob o escopo ativo.
- **Coluna Secundária:**
  1. ***Wallet* de Cartões (Global da Carteira, `REQ-003`, `BR-013`):** Pilha física sobreposta fora de caixa *wrapper*, ordenada pelo vencimento mais próximo. Cartão ativo expande limite disponível, barra de uso e estado da fatura; cartões recolhidos mantêm nome, vencimento e valor da fatura sempre legíveis. Link direto `Ver faturas` → `/carteira/cartoes`.
  2. **Radar de Próximos Vencimentos (Filtrado por Escopo, `REQ-003`, `UX-IA-003`):** Lista cronológica com badge explícito de cobertura (`Reservada`, `X% reservada`, `Descoberta`) e botão **`Selecionar`** habilitando seleção múltipla com barra fixa de ações em lote (**`Reservar`** e **`Quitar lote`**).

### `UX-SCR-002` — Extrato Unificado (`/extrato`) e Fluxo Único de Lançamento (`REQ-009`)
- **Controles de topo:** Campo de busca textual unificado + botão `PDF` (respeitando 100% dos filtros ativos).
- **Linha de filtros:** Período, conta, categoria, escopo, status, `#tags` livres transversais (exibindo totalização filtrada) e botão **`Selecionar pendentes`** para ações em lote (`Reservar` / `Quitar lote`).
- **Lista *hairline*:** Exibe título, badge (`Estorno` ou `Pendente`), data + conta + `#tag`, valor tabular e categoria.
- **Fluxo Único de Lançamento (idêntico em Mobile e Desktop, eliminando `AUD-UX-008`):** Diálogo/folha acessível (`role="dialog"`, `aria-modal="true"`, fechamento seguro via `Escape`) acionado por `+` ou `/extrato`, com seletor de natureza (`Despesa | Entrada | Estorno`) e apenas os campos essenciais visíveis por padrão: valor monetário mascarado, descrição, conta/cartão, categoria (aceitando `both`, sem subcategoria), escopo, data e parcelas (quando cartão). Campos secundários (**`+ Tag`** para `#tags` livres opcionais e **`+ Observação`**) permanecem **recolhidos sob demanda** para preservar a eficiência no uso diário. Exclusão de parcelados oferece 3 escolhas explícitas (`Cancelar`, `Excluir só esta`, `Excluir todas`) — fechar ou pressionar `Escape` **nunca** exclui (`AUD-UX-018`).

### `UX-SCR-003` — Carteira: Contas, Caixinhas, Patrimônio e Cartões (`/carteira` e `/carteira/cartoes`)
- **Sub-navegação por URL real:** `Contas & Caixinhas` (`/carteira`) | `Cartões & Faturas` (`/carteira/cartoes`).
- **Em `/carteira` (`REQ-005`, `REQ-006`, `REQ-007`, `REQ-015`):**
  - Card de **Patrimônio Consolidado** com variação mensal, decomposição por papel (`Operacional`, `Contas`, `Metas/Reserva`) e série histórica (`6m | 12m`);
  - **Contas Operacionais:** saldo atual e ação direta **`Bater saldo`** (diálogo exibe saldo no app, diferença exata e pendências abertas antes de confirmar `balance_adjustment`);
  - **Caixinhas (`CDI` vigente no cabeçalho):** *Caixinha de Contas* (exibindo saldo total, `%` reservado e `Livre para sacar`, bloqueando saques acima do livre com atalho para desreservar, `BR-004`), *Caixinhas de Meta* (anel de progresso, `% CDI`, projeção líquida, média real de aportes e aporte mensal necessário) e *Reserva de Emergência* (cobertura em meses). Ação **`Lançar rendimento`** alterna entre `Valor rendido` e `Saldo no banco` (bloqueando se menor que saldo no app, `BR-009`).
- **Em `/carteira/cartoes` (`REQ-008`):** Seletor de cartão + competência (`YYYY-MM`), total da fatura, valor já pago e saldo restante, ações diretas (**`Quitar`**, **`Pagamento parcial`** genérico ou por item, **`Reservar em Caixinha`**, **`+ Estorno`**) e lista de itens da fatura.

### `UX-SCR-004` — Planejar (`/planejar`, `REQ-010`, `REQ-011`)
- **Recorrências:** Lista de receitas e despesas fixas (horizonte de 60 dias), destacando `data pessimista` e contagem de `regras de distribuição` em entradas recorrentes.
- **Categorias, Tetos e Metas:** CRUD unificado de categorias (`personal | business`, `income | expense | both`), **Tetos de Despesas** (R\$ ou `%` da Receita Prevista) e **Metas de Aporte** (R\$ ou `%` da Receita Prevista) em blocos separados.

### `UX-SCR-005` — Comercial Enxuto (`/comercial`, `REQ-012`, `REQ-013`)
- **Sub-abas com URLs reais:** `Raio-X` (`/comercial`), `Vendas & Fiados` (`/comercial/vendas`), `Clientes` (`/comercial/clientes`), `Catálogo` (`/comercial/catalogo`).
- **Raio-X:** Grade *hairline* com Faturamento (com comparativo `%`), Despesas, Lucro Líquido e Ticket Médio em regime de caixa (`BR-006`), seguido de Resumo de Fiados (aberto vs. vencido), Top Clientes e Produtos/Serviços mais vendidos.
- **Vendas & Fiados:** Lista com busca padronizada, ação direta **`Amortizar`** em fiados e **`Editar`** abrindo o **formulário único enxuto** de venda (cliente inline, itens do catálogo com preço editável, à vista ou fiado, sem empilhamento de modais `AUD-UX-010` e sem campos de estoque/WhatsApp/Pix).

### `UX-SCR-006` — Retrospectiva Mensal *Wrapped* (`/retrospectiva`, `REQ-013`)
- Experiência imersiva de cards sequenciais com barra de progresso superior e navegação `Anterior / Próximo` (toque ou teclado), apresentando os 8 indicadores canônicos de `REQ-013` em 4 slides enxutos, 100% consistentes com os painéis.

### `UX-SCR-007` — Entrada (`/entrar`), Central de Notificações (`/notificacoes`) e Configurações (`/configuracoes`)
- `/entrar` (`REQ-001`): Tela única *dark-first* centralizada com marca Canário e botão único de acesso via **Google OAuth** (com estados de carregamento e erro claro de autenticação; sem cadastro multi-usuário ou onboarding de 7 segmentos).
- `/notificacoes` (`REQ-014`): Lista de alertas com marcação individual/global de lida e seção de preferências por tipo de alerta, antecedência em dias e ativação de **Web Push (iOS PWA / Desktop)**.
- `/configuracoes` (`REQ-002`): Exclusivamente preferências pessoais, ativação do modo comercial, nome comercial opcional e encerramento de sessão Google OAuth (sem 7 segmentos, Pix ou templates WhatsApp).
