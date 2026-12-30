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
last_updated: 2026-12-30
---

# Especificação de Telas, Anatomia e Estados de Interação (`UX-002`)

> **Estado do documento:** Especificação normativa aprovada (`approved`) consolidando a validação empírica tela a tela do **Movimento 3** de [`GOV-004`](../governance/ux-and-design-system-protocol.md) nos 7 protótipos clicáveis aprovados em `iPhone 390px` e `Desktop`. Especificação **100% agnóstica de stack tecnológica**.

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
- **Cabeçalho estável:** Seletor mensal (`Mês AAAA`), pílula da Retrospectiva (`/retrospectiva`, exibida **somente ao navegar para um mês anterior fechado**), atalho mobile **`Vendas`** com ícone de loja (quando modo comercial ativo, eliminando ambiguidade com o filtro `Comercial`) e sino global de notificações com ponto indicador de não lidas (`/notificacoes`). Zero ícone de privacidade (`NFR-UX-001`).
- **Topo prioritário — Card Retrátil de Pendências (`REQ-016`):** Exibido somente quando houver pendências com `due_date <= hoje` (`America/Sao_Paulo`). Título **`N pendências`** (ou `1 pendência`) e subtítulo **`M atrasada(s)`** (oculto quando zero atrasadas). Cada linha exibe ícone vetorial em *squircle*, título, badge apenas para exceções (`Atrasada` ou `Reservada`), data + **conta afetada**, valor tabular e botão operacional discreto com verbo explícito (**`Pagar`** ou **`Receber`**).
- **Layout responsivo único:** 1 coluna em `390px` (posicionando a ***Wallet* de Cartões** logo abaixo do *Resumo Mensal*); 2 colunas assimétricas (`1.32fr : 1fr`) em Desktop (`≥ 1024px`).
- **Coluna Principal:**
  1. **Card *Livre para gastar* (Global da Carteira, `REQ-004`, `BR-005`):** Rótulo + badge `Próx. 60 dias` (ou `Déficit -R$ X · DD/Mês` em `semantic.danger`), valor heroico (`type.hero`), curva SVG da projeção de 60 dias com ponto no vale mínimo e rodapé de dois números exatos (`Operacional` e `A vencer`) que fecham ao centavo. Zero parágrafos explicativos (`DS-PRIN-001`).
  2. **Zona Filtrada por Escopo (`Todos | Pessoal | Comercial`, `UX-IA-003`):**
     - **Resumo Mensal & Meta de Aporte (`REQ-003`, `REQ-011`):** Grade *hairline* sem sub-caixas (2 colunas `Entradas | Despesas` + linha ampla `Balanço realizado | Economia` em `390px`; 3 colunas em Desktop), com `Consolidado` em destaque e `Prev.` em `text.muted`. No rodapé do mesmo card, separado por divisor *hairline*, exibe a faixa compacta de **Meta de Aporte** com barra em `semantic.positive` (oculta no escopo exclusivamente *Comercial*). Proibido truncar dígitos monetários (`DS-TOK-006`).
     - **Por Categoria — Despesas e Entradas (`REQ-003`, `REQ-011`):** Card próprio com alternância limpa **`Despesas | Entradas`** no cabeçalho (reagindo ao escopo ativo), ordenado pelo maior valor total e exibindo valor consolidado + fatia (`%`) sobre o total. A barra mostra a parcela consolidada sólida e, quando houver pendências planejadas no mês, uma extensão translúcida + **`Prev. R$ X`** (total previsto da categoria) alinhado à direita abaixo da barra. Em `Despesas`, tetos folgados permanecem silenciosos no Painel e **apenas tetos em atenção (`80%–99%` em `semantic.warning`) ou estourados (`≥ 100%` em `semantic.danger`)** exibem badge discreto (`Y% do teto`), com link **`Ver tetos →`** no rodapé para `/planejar`; em `Entradas`, valores e barras usam `semantic.positive`.
     - **Evolução Mensal (`REQ-003`):** Alternância `6m | 12m` exibindo Entradas, Despesas e Balanço sob o escopo ativo.
- **Coluna Secundária:**
  1. ***Wallet* de Cartões (Global da Carteira, `REQ-003`, `BR-013`, `DS-TOK-008`):** Pilha física sobreposta fora de caixa *wrapper*, com cartões recolhidos acima e o **cartão em destaque (próximo vencimento / selecionado) aberto na posição mais inferior** da pilha. Cada cartão exibe o tema *dark-first* (`DS-TOK-008`) inferido automaticamente pelo nome (fallback `obsidian`) ou personalizado manualmente pelo usuário. Cartão ativo expande limite disponível, barra de uso e estado da fatura; cartões recolhidos mantêm nome, vencimento e valor da fatura sempre legíveis. Link direto `Ver faturas` → `/carteira/cartoes`.
  2. **Radar de Próximos Vencimentos (Filtrado por Escopo, `REQ-003`, `UX-IA-003`):** Lista cronológica com badge explícito de cobertura (`Reservada`, `X% reservada`, `Descoberta`) e botão **`Selecionar`** habilitando seleção múltipla com barra fixa de ações em lote (**`Reservar`** e **`Quitar lote`**).

### `UX-SCR-002` — Extrato Unificado (`/extrato`) e Fluxo Único de Lançamento (`REQ-009`)
- **Topo enxuto:** Cabeçalho em 1 linha (`Extrato` + seletor mensal + botão `PDF` respeitando 100% dos filtros ativos) seguido de linha única com **Busca textual** + botão **`Filtros`** (com contador numérico quando ativo) abrindo folha dedicada (escopo, status, conta, categoria). Chips removíveis aparecem apenas quando houver filtro aplicado; zero fileiras fixas de dropdowns.
- **Ações em lote:** Botão **`Selecionar pendentes`** filtra automaticamente a lista para exibir **somente os lançamentos pendentes** e fixa a barra inferior com **`Reservar`** e **`Quitar lote`**.
- **Lista *hairline* limpa (sem botões repetidos por linha):** Exibe título, conta, categoria, valor tabular e destaque visual claro para pendências (barra lateral `3px` + fundo suave + badge alinhado sob o valor: `Atrasada` em coral, `Pendente` em âmbar, `Reservada` / `X% reservada` em azul-info; consolidados permanecem silenciosos). Clicar em qualquer lançamento abre a folha de edição — e, quando pendente, oferece ações diretas de **`Pagar/Receber agora`** e **`Reservar` / `Ajustar reserva`** na *Caixinha de Contas*.
- **Fluxo Único de Lançamento (idêntico em Mobile e Desktop, eliminando `AUD-UX-008`):** Diálogo/folha acessível (`role="dialog"`, `aria-modal="true"`, fechamento seguro via `Escape`) acionado por `+` ou `/extrato`, com seletor de natureza (`Despesa | Entrada | Estorno | Transferência`) e apenas os campos essenciais visíveis por padrão: valor monetário com separador decimal fixo, descrição, conta/cartão, categoria (aceitando `both`), escopo, data, status e parcelas (quando cartão). Campos secundários (**`+ Recorrência`** e **`+ Observação`**) permanecem **recolhidos sob demanda**. Os botões finais de exclusão (lançamentos simples e parcelados com 3 escolhas explícitas: `Cancelar`, `Excluir só esta`, `Excluir todas`) utilizam confirmação por clique/toque longo (*hold-to-delete*, `DS-COMP-001`) — fechar ou pressionar `Escape` **nunca** exclui (`AUD-UX-018`).

### `UX-SCR-003` — Carteira: Contas, Caixinhas, Patrimônio e Cartões (`/carteira` e `/carteira/cartoes`)
- **Sub-navegação por URL real:** `Contas & Caixinhas` (`/carteira`) | `Cartões & Faturas` (`/carteira/cartoes`).
- **Em `/carteira` (`REQ-005`, `REQ-006`, `REQ-007`, `REQ-015`):**
  - Card de **Patrimônio Consolidado** com variação mensal, decomposição por papel (`Operacional`, `Caixinha de Contas`, `Metas/Reserva`) e série histórica (`6m | 12m`);
  - **Contas Operacionais:** lista limpa sem botões por linha; clicar na conta abre folha com **`Bater saldo`** (exibe saldo no app, diferença exata e pendências abertas antes de confirmar `balance_adjustment`) e **`Transferir`**;
  - **Card `Rendimentos da carteira` (`REQ-015`, `BR-003`, `BR-009`, `BR-013`):**
    - *Anatomia e layout:* card único com divisor *hairline* (zero cards aninhados `DS-COMP-004`, zero prosa explicativa `DS-PRIN-001`), posicionado logo abaixo do card `Patrimônio total` (na coluna esquerda no Desktop e como 2º card no fluxo linear do Mobile `390px`). Cabeçalho com título **`Rendimentos da carteira`** e controle segmentado **`Mês | Ano`**. Bloco de KPIs destacando o realizado do período (`Realizado em Mês/AAAA` ou `Realizado em AAAA`), subtítulo discreto de referência CDI (`CDI X% a.a. · líquido de IR`, sinalizando cache quando fallback) e grade 2 colunas exibindo **`Projeção mensal`** (`+R$ X/mês`) e **`Projeção 12 meses`** (`+R$ Y`) considerando exclusivamente `goal_pocket` e `emergency_reserve` (`BR-009`, `BR-013`);
    - *Decomposição hairline por caixinha e interações:* lista unificada das caixinhas com rendimento realizado no período/ano e das caixinhas ativas elegíveis a projeção (`goal_pocket` e `emergency_reserve`); cada linha exibe nome (normalizando `"Contas"` para `Caixinha de Contas` em `bills_pocket`), badge compacto (`% CDI` quando configurado ou `Arquivada`), valor realizado no período à direita e metadados em 1 linha (`Proj. +R$ X/mês · +R$ Y/12m · IR Z%` quando elegível; para `bills_pocket` presente por rendimento realizado, subtítulo neutro **`Saldo volátil · sem projeção`** — ou `Ano: +R$ X · Saldo volátil` na aba `Mês` quando realizado no mês for `0` e no ano `> 0`). Clicar em caixinha ativa (incluindo `bills_pocket`) abre a folha de ações da caixinha (permitindo acionar `Lançar rendimento` ou editar `% CDI` em 1 toque); caixinhas arquivadas permanecem somente informativas (não clicáveis);
    - *Estados:* (1) com dados (realizado + projeções); (2) sem rendimentos realizados no período selecionado, mas com projeções CDI ativas (exibe `R$ 0,00` no realizado, aviso compacto do período sem registros e mantém projeções mensais/12m e decomposição CDI visíveis); (3) sem rendimentos realizados no ano e sem caixinhas com `% CDI` configurado (estado vazio compacto e acionável com CTA direto para criar caixinha ou lançar rendimento);
    - *Integridade tipográfica (`DS-TOK-006`):* todos os valores monetários usam `tabular-nums lining-nums` e `whitespace-nowrap`, com **zero truncamento** (`truncate`/`text-ellipsis` proibidos) em `390px` e Desktop.
  - **Caixinhas (`CDI` vigente no cabeçalho):**
    - ***Caixinha de Contas* (`bills_pocket`):** exibe saldo total, `%` reservado, `Livre para sacar`, badge de `% CDI` (somente quando configurado) e linha compacta exibindo apenas **`Rendimento acumulado`** quando `> 0` (sem `Projeção líquida (12m)`, `BR-009`), normalizando o título exibido para **`Caixinha de Contas`** quando o nome cadastrado for apenas o genérico `"Contas"` (preservando nomes customizados mais específicos), sem subtítulo redundante (`DS-PRIN-001`), preservando todas as ações (`Lançar rendimento`, `Sacar / Transferir`, `Depositar`, `Gerenciar`), bloqueando saques acima do livre com atalho para desreservar (`BR-004`) e exibindo lista limpa de pendências reservadas clicáveis para ajustar/desreservar. No formulário de criação/edição da conta, expõe o campo **`% do CDI (opcional)`** (vazio por padrão, sem campos de meta).
    - ***Caixinhas de Meta* (`goal_pocket`) e *Reserva de Emergência* (`emergency_reserve`):** sob o cabeçalho de seção `Reserva & Metas` (com badge do CDI vigente), cada caixinha é renderizada em seu próprio card individual (sem cards aninhados `DS-COMP-004`), exibindo anel de progresso, `% CDI`, projeção líquida, média real de aportes, aporte mensal necessário e cobertura em meses (na Reserva), com os KPIs agrupados em superfície sutil.
    - **Folha de ações e `Lançar rendimento`:** clicar em qualquer caixinha (inclusive `bills_pocket`, via atalho direto ou `Gerenciar`) abre a folha com **`Lançar rendimento`**, **`Aportar`** e **`Resgatar`**. A folha `Lançar rendimento` alterna entre `Valor rendido` e `Saldo no banco` (preservando o bloqueio inline `BR-009`). Exclusivamente em `bills_pocket`, exibe o seletor **`Destino do rendimento`** com 3 opções: (1) **`Manter na caixinha`** (padrão); (2) **`Enviar para outra conta`** (seletor de contas ativas exceto a própria caixinha, com resumo explícito ao combinar com `Saldo no banco` esclarecendo que o rendimento foi registrado e transferido); e (3) **`Aplicar em reserva`** (seletor unificado de despesas pendentes e faturas descobertas mostrando `Falta R$ X`, resumo transparente da divisão *Reservado / Excedente livre* quando o rendimento exceder o descoberto, e estado vazio explícito desabilitando `Registrar` quando não houver pendência ou fatura descoberta). Em `goal_pocket` e `emergency_reserve`, o fluxo permanece sem seletor de destino. Todos os valores monetários usam `tabular-nums` e `whitespace-nowrap` sem quebra entre `R$` e dígitos em `390px`.
- **Em `/carteira/cartoes` (`REQ-008`, `DS-TOK-008`):** *Wallet* empilhada com o cartão em destaque na posição mais inferior exibindo o tema *dark-first* inferido automaticamente pelo nome (ou personalizado pelo usuário) + seletor de competência (`YYYY-MM`), total da fatura, valor já pago e saldo restante, ações diretas (**`Quitar`**, **`Parcial`** genérico ou por item, **`Reservar`**, **`+ Estorno`**) e lista de itens da fatura. O formulário de cadastro/edição de cartão (`CardFormSheet`) expõe o seletor compacto de **Aparência** (`Automático` + 10 temas curados em grade 5×2 com alvos de toque `≥ 44×44px`, pré-visualização imediata ao vivo do cartão e zero prosa didática conforme `DS-PRIN-001`).

### `UX-SCR-004` — Planejar (`/planejar`, `REQ-010`, `REQ-011`)
- **Recorrências:** Lista limpa sem botões por linha de receitas e despesas fixas (horizonte de 60 dias), destacando `data pessimista` e contagem de `regras de distribuição` em entradas recorrentes. Clicar no item abre a edição de valor/dia/conta, **Regras de distribuição** (em entradas), **Pausar/Retomar** e **Excluir** (preservando pagos, com confirmação final *hold-to-delete* conforme `DS-COMP-001`).
- **Categorias, Tetos e Metas:** CRUD unificado de categorias (`personal | business`, `income | expense | both`), **Tetos de Despesas** (R\$ ou `%` da Receita Prevista) e **Metas de Aporte** (R\$ ou `%` da Receita Prevista) em blocos separados, adotando *hold-to-delete* (`DS-COMP-001`) nos botões finais de exclusão.

### `UX-SCR-005` — Comercial Enxuto (`/comercial`, `REQ-012`, `REQ-013`)
- **Cabeçalho com seletor mensal** + **Sub-abas com URLs reais:** `Raio-X` (`/comercial`), `Vendas` (`/comercial/vendas`), `Clientes` (`/comercial/clientes`), `Catálogo` (`/comercial/catalogo`).
- **Raio-X:** Grade *hairline* com Faturamento (com comparativo `%`), Despesas, Lucro Líquido e Ticket Médio em regime de caixa (`BR-006`), seguido de Resumo de Fiados (aberto vs. vencido), Top Clientes e Produtos/Serviços mais vendidos.
- **Vendas & Fiados:** Lista limpa com busca e destaque lateral de status (`Vencido` coral, `Em aberto` âmbar). Clicar na venda abre a folha única com **`Amortizar fiado`** (quando aplicável) e edição/criação enxuta (cliente inline sem empilhar modais `AUD-UX-010`, itens do catálogo com preço editável, à vista ou fiado, sem campos de estoque/WhatsApp/Pix). Botões finais de exclusão/estorno/inativação em vendas, amortizações, clientes e catálogo adotam o padrão *hold-to-delete* (`DS-COMP-001`).

### `UX-SCR-006` — Retrospectiva Mensal *Wrapped* (`/retrospectiva`, `REQ-013`)
- Experiência imersiva de cards sequenciais com barra de progresso superior e navegação `Anterior / Próximo` (toque ou teclado), apresentando os 8 indicadores canônicos de `REQ-013` em 4 slides enxutos, 100% consistentes com os painéis.

### `UX-SCR-007` — Entrada (`/entrar`), Central de Notificações (`/notificacoes`) e Configurações (`/configuracoes`)
- `/entrar` (`REQ-001`): Tela única *dark-first* centralizada com marca Canário e botão único de acesso via **Google OAuth** (com estados de carregamento e erro claro de autenticação; sem cadastro multi-usuário ou onboarding de 7 segmentos).
- `/notificacoes` (`REQ-014`): Lista de alertas com marcação individual/global de lida e seção de preferências por tipo de alerta, antecedência em dias e ativação de **Web Push (iOS PWA / Desktop)**.
- `/configuracoes` (`REQ-002`): Exclusivamente preferências pessoais, ativação do modo comercial, nome comercial opcional e encerramento de sessão Google OAuth (sem 7 segmentos, Pix ou templates WhatsApp).

---

## 3. Referências Visuais Aprovadas (*Golden Visual References*)

Conforme [`GOV-004`](../governance/ux-and-design-system-protocol.md), os protótipos interativos finais aprovados abaixo servem como referência visual fiel para a implementação limpa no Bloco 5+ (em caso de divergência pontual, os documentos normativos `PRD-*`, `DS-*` e `UX-*` prevalecem):

| Tela / Especificação | Referência Visual Aprovada | Cobertura |
| :--- | :--- | :--- |
| `UX-SCR-001` — Painel Principal | [`01-dashboard.html`](./prototypes/01-dashboard.html) | Dashboard, Card de Pendências, *Livre para Gastar* (saudável/déficit), Filtro de Escopo, *Wallet* e Ações Rápidas |
| `UX-SCR-002` — Extrato Unificado | [`02-extract.html`](./prototypes/02-extract.html) | Busca + Folha de Filtros, Fluxo Único de Lançamento, Reserva individual, Ações em Lote e PDF |
| `UX-SCR-003` — Carteira & Patrimônio | [`03-wallet.html`](./prototypes/03-wallet.html) | Contas Operacionais, Bater Saldo, Caixinha de Contas, Reserva/Metas CDI, Rendimentos e Patrimônio |
| `UX-SCR-003` — Cartões & Faturas | [`04-credit-cards.html`](./prototypes/04-credit-cards.html) | *Wallet* empilhada, Faturas por competência, Quitação, Pagamento Parcial (livre/por item), Estorno e Reserva |
| `UX-SCR-004` — Planejar | [`05-planning.html`](./prototypes/05-planning.html) | Recorrências (com regras de distribuição), Tetos de Despesa, Metas de Aporte e Categorias |
| `UX-SCR-005` — Comercial Enxuto | [`06-commercial.html`](./prototypes/06-commercial.html) | Raio-X Comercial, Vendas & Fiados, Amortizações, Ficha de Clientes e Catálogo |
| `UX-SCR-006` / `UX-SCR-007` | [`07-wrapped-notifications-settings-login.html`](./prototypes/07-wrapped-notifications-settings-login.html) | Retrospectiva *Wrapped*, Central de Notificações + Web Push, Configurações e Login Google OAuth |
