---
doc_id: PRD-003
title: Requisitos Funcionais Verificáveis — Canário 1.0
status: approved
normative: true
owner_scope: product
depends_on:
  - GOV-001
  - GOV-003
  - PRD-001
  - PRD-002
last_updated: 2026-12-30
---

# Requisitos Funcionais Verificáveis (`PRD-003`)

> **Estado do documento:** Especificação normativa aprovada (`approved`) consolidando o Movimento 4 de [`GOV-003`](../governance/requirements-engineering-protocol.md) após validação final do decisor humano. Os requisitos abaixo especificam **intenção, hierarquia de informação, entradas/saídas lógicas e critérios objetivos de aceitação**, preservando liberdade ao **Bloco 3 (UX e Design System)** para definir layout, componentes e mecânica visual (respeitando as preferências explícitas de produto indicadas).

---

## 1. Acesso, Conta Única e Configurações

### `REQ-001` — Autenticação Single-User via Google OAuth
- **Intenção:** Permitir acesso seguro e exclusivo do titular único da conta.
- **Entradas/Saídas:** Fluxo OAuth Google → sessão autenticada isolada ao único titular (`user_id`), sem cadastro multi-usuário, organizações ou RBAC.
- **Critérios de Aceitação:**
  1. Usuário autentica via Google OAuth e acessa imediatamente sua área financeira;
  2. Qualquer requisição não autenticada a dados ou ações do aplicativo é bloqueada na camada de servidor;
  3. Novo usuário recebe provisionamento inicial mínimo limpo (sem categorias hardcoded de barbearia e sem onboarding de 7 segmentos).

### `REQ-002` — Configurações Enxutas do Usuário e do Modo Comercial
- **Intenção:** Centralizar preferências essenciais sem complexidade de ERP.
- **Entradas/Saídas:** Ativação/desativação opcional da camada comercial, nome de exibição comercial (opcional) e preferências de notificação.
- **Critérios de Aceitação:**
  1. Alterar preferências persiste imediatamente sem recriar categorias legadas;
  2. Não existem seletores de 7 segmentos, configuração de chave Pix ou templates de WhatsApp.

---

## 2. Painel Principal, Pendências do Dia e Visão de Caixa

### `REQ-003` — Painel Principal: Resumo Mensal, Evolução, Radar, Taxa de Economia e Wallet de Cartões
- **Intenção:** Dar clareza imediata da saúde financeira do mês, dos próximos compromissos e dos cartões de crédito.
- **Entradas/Saídas:** Período mensal (`YYYY-MM`) + filtro opcional por escopo (`Todos` [padrão] | `Pessoal` | `Comercial`) →
  - **Destaque primário:** totais **Consolidados** de Entradas, Despesas Líquidas e Balanço (`BR-002`);
  - **Informação complementar:** totais **Previstos** do mês (Consolidado + pendentes);
  - Distribuição de **Entradas e Despesas por Categoria** + acompanhamento de **Tetos de Despesa e Metas de Dinheiro Guardado** (`BR-010`);
  - **Taxa de Economia do mês (%)** (`BR-013`);
  - **Evolução Mensal (6 ou 12 meses):** série comparativa de Entradas, Despesas e Balanço;
  - **Radar de Próximos Vencimentos:** contas e faturas próximas indicando explicitamente o estado de cobertura (*Reservado / Parcialmente reservado / Descoberto*);
  - **Cartões de Crédito em formato *wallet*** *(preferência explícita de produto; detalhamento visual no Bloco 3)*: ordenados pelo cartão com a próxima fatura a vencer primeiro (`BR-013`), exibindo fechamento, vencimento, valor da fatura atual e limite disponível.
- **Critérios de Aceitação:**
  1. Por padrão exibe Pessoal + Comercial consolidados e permite filtrar por escopo (`Pessoal` ou `Comercial`) atualizando todos os blocos do painel sob a mesma fonte de verdade;
  2. Todos os números obedecem estritamente a `BR-002`, `BR-003` e `BR-013` (excluindo transferências e ajustes; abatendo estornos `refund`);
  3. Despesas pagas via *Caixinha de Contas* aparecem normalmente nos totais, categorias e evolução (`BR-004`);
  4. O cartão com vencimento mais próximo aparece primeiro na *wallet* e o Radar exibe o estado de cobertura atualizado em tempo real.

### `REQ-004` — Indicador "Livre para Gastar" (Fluxo Sequencial Futuro)
- **Intenção:** Informar com precisão quanto pode ser gasto hoje sem comprometer despesas futuras (inclusive na virada de mês).
- **Entradas/Saídas:** Saldos de contas operacionais + despesas pendentes/futuras (abatidas das reservas em caixinha; faturas contadas pelo saldo descoberto da fatura) + receitas confiáveis futuras previstas (na data mais pessimista, excluindo atrasadas e excluindo fiados) → valor **Livre para Gastar** e, quando aplicável, déficit projetado e data/evento gargalo (`BR-005`).
- **Critérios de Aceitação:**
  1. Saldos de `goal_pocket`, `emergency_reserve` e `bills_pocket` nunca inflam o valor livre;
  2. Fiados em aberto nunca inflam o valor livre (só impactam após amortização efetiva no caixa);
  3. Reservar parcial ou totalmente uma despesa futura/fatura na *Caixinha de Contas* reduz imediatamente a parcela descoberta;
  4. Quando uma receita prevista ultrapassa sua data prevista sem confirmação, sai automaticamente da projeção e recalcula o valor livre na hora;
  5. Despesas no início do mês seguinte (ex.: financiamento dia 1) reduzem o valor livre caso saldo + entradas intermediárias não as cubram.

### `REQ-016` — Card Retrátil de Pendências do Dia e Atrasadas com Confirmação Rápida
- **Intenção:** Garantir que nenhum vencimento do dia ou atrasado passe despercebido e que o caixa só consolide lançamentos após confirmação explícita do usuário (`BR-002`).
- **Entradas/Saídas:** Lançamentos `pending` (entradas e saídas) com `due_date <= hoje` (em `America/Sao_Paulo`) → **card retrátil em destaque prioritário no topo da tela** *(preferência explícita de produto; estilo/animação definidos no Bloco 3)* listando pendências do dia e atrasadas com ação direta de confirmar pagamento/recebimento.
- **Critérios de Aceitação:**
  1. O card aparece apenas quando houver ao menos uma entrada ou saída prevista para hoje ou atrasada (`pending`); pode ser recolhido/expandido pelo usuário;
  2. Nenhum lançamento é consolidado automaticamente no caixa ao virar o dia; se não confirmado, continua listado no card marcado como **atrasado** nos dias seguintes;
  3. Confirmar pelo botão rápido consolida o lançamento na data efetiva do pagamento (`paid_at`) com proteção de idempotência (`BR-012`) e, quando for entrada recorrente com `allocation_rules`, dispara a sugestão de distribuição (`REQ-010`).

---

## 3. Contas, Caixinhas, Reservas e CDI

### `REQ-005` — Gestão de Contas, Transferências Atômicas e "Bater Saldo com o Banco"
- **Intenção:** Manter o retrato fiel de todas as contas operacionais e caixinhas com reconciliação sem atrito.
- **Entradas/Saídas:** CRUD/arquivamento de contas por papel (`operational`, `bills_pocket`, `goal_pocket`, `emergency_reserve`), transferências atômicas entre contas/caixinhas e fluxo **"Bater Saldo com o Banco"** (informar saldo atual real do banco → cálculo da diferença, listagem de pendências recentes abertas na conta e opção de gerar `balance_adjustment` atômico).
- **Critérios de Aceitação:**
  1. Toda transferência gera duas pernas atômicas vinculadas (`transfer_group_id`); excluir ou editar uma perna atualiza/estorna a outra (`BR-003`);
  2. Transferências e ajustes de saldo nunca aparecem como receita, despesa ou faturamento comercial;
  3. No fluxo "Bater Saldo com o Banco", o usuário visualiza a diferença exata e eventuais pendências abertas antes de confirmar o ajuste.

### `REQ-006` — Caixinha de Contas, Reservas e Rendimento com Destino Atômico
- **Intenção:** Permitir separar dinheiro para contas futuras e faturas sem marcá-las como pagas, com gestão reversível, rendimento opcional em `% do CDI` e escolha atômica do destino do rendimento.
- **Entradas/Saídas:**
  - Seleção de `bills_pocket` + despesa pendente (ou fatura) + valor a reservar, reduzir ou desreservar → atualização do estado (`unreserved` | `partially_reserved` | `reserved`) e do saldo disponível para reservar (`BR-004`);
  - Configuração opcional de `% do CDI` na `bills_pocket` (sem campos de meta) e ação manual **"Lançar Rendimento"** (por valor rendido ou por saldo atual no banco) com escolha atômica de destino (`manter na caixinha` [padrão] | `transferir para outra conta/caixinha` | `aplicar em reserva` de despesa pendente ou fatura descoberta) (`BR-003`, `BR-004`, `BR-009`).
- **Critérios de Aceitação:**
  1. O usuário consegue reservar (100% ou parcial), reduzir ou desfazer (desreservar) a cobertura mantendo `status = 'pending'`;
  2. O sistema bloqueia com mensagem clara qualquer saque/transferência da `bills_pocket` que ultrapasse o saldo não reservado, orientando a liberar reservas antes;
  3. Se o valor da fatura/despesa aumentar, volta automaticamente para `partially_reserved`; se diminuir abaixo do reservado, o excedente retorna ao disponível **na mesma caixinha**;
  4. Quitar usando a `bills_pocket` consome a reserva e debita a caixinha atomicamente; quitar usando **outra conta** libera automaticamente a reserva na `bills_pocket` (`BR-004`);
  5. `bills_pocket` aceita `% do CDI` opcional informativo (`null` por padrão, configurável `>= 0` e limpável), exibe badge de `% CDI` quando configurado e não expõe campos de meta nem projeção de rendimento (`BR-009`);
  6. A ação "Lançar Rendimento" em `bills_pocket` funciona nos modos *valor rendido* e *saldo no banco* (preservando o bloqueio `saldo_informado < saldo_atual_no_app`) e executa atomicamente o destino escolhido: (a) manter livre na caixinha; (b) transferir para outra conta ou caixinha ativa preservando `Σ(reservas) <= saldo_atual` (inclusive quando a caixinha estava 100% reservada); ou (c) aplicar em reserva de despesa pendente ou fatura descoberta (`min(rendimento, valor_descoberto)`), mantendo eventual excedente livre na própria caixinha e bloqueando sem mutação quando o alvo já estiver 100% reservado ou quitado (`BR-003`, `BR-004`, `BR-009`).

### `REQ-007` — Caixinhas de Meta e Reserva de Emergência (CDI Automático, Metas e Rendimentos)
- **Intenção:** Gerir separadamente a **Caixinha de Reserva de Emergência** (`emergency_reserve`) e as **Caixinhas de Meta** (`goal_pocket`), acompanhando projeções líquidas e ritmo de aportes.
- **Entradas/Saídas:** Papel explícito (`emergency_reserve` ou `goal_pocket`), `% do CDI`, meta optativa (`target_amount`, `target_date` ou meses de custo de vida) e ação manual de "Lançar Rendimento" (por valor rendido ou por saldo atual no banco — mecanismo compartilhado opcionalmente com `bills_pocket` conforme `REQ-006`, mantendo metas e cobertura exclusivas de `goal_pocket`/`emergency_reserve`).
- **Critérios de Aceitação:**
  1. Usa automaticamente a taxa CDI oficial vigente (com fallback em cache) e desconta IR regressivo conforme prazo restante até `target_date` (fallback `22,5%` sem prazo) (`BR-009`);
  2. Exibe projeção de rendimento líquido, **média real de aportes mensais** e, havendo meta + prazo, o **aporte mensal necessário** com juros compostos;
  3. Lançar rendimento aceita "valor que rendeu" ou "saldo atual no banco" — bloqueando quando `saldo_informado < saldo_atual_no_app` e orientando a lançar resgate ou ajuste de saldo (em `goal_pocket` e `emergency_reserve`, sem seletor de destino alternativo);
  4. `goal_pocket` e `emergency_reserve` alimentam tanto os rendimentos realizados (`kind = 'yield'`) quanto as projeções líquidas consolidadas (mensal e 12 meses) de **Rendimentos da Carteira** em `REQ-015` (`BR-009`, `BR-013`).

---

## 4. Cartões, Extrato, Recorrências, Categorias e Orçamentos

### `REQ-008` — Cartões de Crédito, Parcelamentos, Pagamentos Parciais e Estornos
- **Intenção:** Controlar limite, compras à vista/parceladas, estornos e pagamentos integrais ou parciais de fatura sem falhas de ciclo.
- **Entradas/Saídas:** Cadastro de cartão (`closing_day`, `due_day`, limite), compras à vista/parceladas, estornos no cartão (`kind = 'refund'`), faturas por competência e pagamento integral, por itens específicos ou **pagamento parcial genérico** (`BR-008`).
- **Critérios de Aceitação:**
  1. Alterar `due_day` do cartão nunca oculta compras de ciclos anteriores;
  2. Pagamento parcial genérico registra a saída na conta na data do pagamento e abate atomicamente o saldo restante da fatura sem duplicar valores na quitação final; também é possível quitar itens específicos;
  3. Estorno no cartão entra como crédito na fatura, abatendo o total a pagar, o limite utilizado e a categoria da despesa;
  4. Faturas podem receber reservas parciais ou totais vinculadas a uma *Caixinha de Contas* (`REQ-006`).

### `REQ-009` — Extrato Unificado, Estornos/Reembolsos, Ações em Lote e Exportação PDF
- **Intenção:** Oferecer um único fluxo consistente para operar lançamentos individuais ou em lote e exportar relatórios limpos.
- **Entradas/Saídas:** Lançamentos (`income`, `expense`, `refund`, `transfer`, `balance_adjustment`, `yield`), filtros (período, conta, categoria, escopo, status, busca textual), ações em lote (quitar ou reservar múltiplas pendências selecionadas) e exportação em **PDF**.
- **Critérios de Aceitação:**
  1. Existe um único fluxo de criação/edição com as mesmas capacidades e validações em mobile e desktop;
  2. Estornos/reembolsos (`refund`) em conta corrente somam no saldo da conta e abatem a categoria de despesa vinculada sem inflar receitas (`BR-002`);
  3. Ações em lote (quitação rápida ou reserva em caixinha) executam atomicamente com proteção de idempotência (`BR-012`);
  4. Excluir lançamento parcelado oferece cancelamento explícito seguro (fechar o diálogo nunca exclui nada);
  5. Exportação **PDF** respeita exatamente os filtros ativos no extrato (XLSX e CSV ficam em `horizon-1.1+`).

### `REQ-010` — Recorrências, Data Pessimista e Regras de Distribuição de Entradas
- **Intenção:** Automatizar contas fixas e transformar o recebimento de entradas recorrentes em um plano rápido de separação de dinheiro.
- **Entradas/Saídas:** Recorrências mensais/anuais (`income` ou `expense`); para entradas recorrentes, `pessimistic_day` e `allocation_rules` (valor fixo ou `%`, apontando para caixinhas e/ou vinculadas a despesas recorrentes).
- **Critérios de Aceitação:**
  1. Recorrências ativas projetam/materializam pendentes com horizonte mínimo de **60 dias / 2 meses à frente** (`BR-011`);
  2. Ao confirmar o recebimento de uma entrada recorrente com regras configuradas, o sistema apresenta as transferências e reservas sugeridas para execução confirmada pelo usuário (`BR-010`);
  3. Editar recorrência propaga mudanças apenas a futuros `pending`; pausar ou excluir remove futuros `pending` mantendo 100% dos `paid` intactos (`BR-011`).

### `REQ-011` — Categorias, Tetos de Despesa e Metas de Dinheiro Guardado
- **Intenção:** Classificar movimentações e acompanhar mensalmente limites de gastos e metas de aportes em caixinhas.
- **Entradas/Saídas:** CRUD de categorias (`personal` | `business`; `income` | `expense` | `both`), **Tetos de Despesa** (por categoria/escopo, em R\$ ou `%` da Receita Mensal Prevista) e **Metas de Dinheiro Guardado** (aportes em caixinhas de meta/reserva, em R\$ ou `%` da Receita Mensal Prevista) (`BR-010`).
- **Critérios de Aceitação:**
  1. Categorias `both` são aceitas tanto em entradas quanto em saídas;
  2. Tetos e metas configurados em `%` calculam seu alvo sobre a **Receita Mensal Prevista** do mês e repetem-se automaticamente todo mês até serem editados;
  3. O progresso reflete em tempo real o consolidado (e previsto, nos tetos de despesa) do mês.

---

## 5. Camada Comercial Enxuta, Fiados e Patrimônio

### `REQ-012` — Catálogo Simples, Clientes, Vendas/Atendimentos e Fiados
- **Intenção:** Registrar receitas comerciais e vendas a prazo com o mínimo de atrito.
- **Entradas/Saídas:** Catálogo (`product`/`service` + preço padrão, sem estoque/peças), clientes (cadastro simples + histórico completo), registro e edição de vendas (à vista ou fiado) e registro/estorno de amortizações de fiado.
- **Critérios de Aceitação:**
  1. Vendas podem ser editadas após criadas com validação atômica de integridade contra valores já amortizados (`BR-007`);
  2. A ficha do cliente exibe histórico completo de vendas, fiados em aberto e faturamento efetivamente recebido acumulado;
  3. Não existem telas ou campos de estoque, peças por serviço, clube de assinaturas, radar de retorno, selo VIP ou WhatsApp.

### `REQ-013` — Painel Comercial (Raio-X Enxuto) e Retrospectiva Mensal (*Wrapped*)
- **Intenção:** Entregar inteligência comercial consistente com o caixa e fechamento mensal memorável em formato *Wrapped*.
- **Entradas/Saídas:** Período selecionado →
  - **Faturamento Comercial**, **Despesas Comerciais**, **Lucro Líquido Comercial** e **% de participação comercial** nas entradas totais (com evolução mensal e comparativo % vs. período anterior, `BR-006`, `BR-013`);
  - **Ticket Médio**;
  - **Resumo de Fiados:** total a receber em aberto vs. total vencido;
  - **Produtos/Serviços mais vendidos** e **Faturamento por Cliente / Top Clientes** (ambos por **valor efetivamente recebido no caixa**, `BR-006`);
  - **Retrospectiva Mensal em formato *Wrapped*** *(preferência explícita de produto; visual/cards definidos no Bloco 3)* contendo no mínimo: Entradas, Despesas Líquidas, Balanço, Taxa de Economia, Top 3 Categorias de Despesa, Maior Gasto único, Total guardado em Caixinhas e (se modo comercial ativo) Faturamento/Lucro Comercial + Top Cliente.
- **Critérios de Aceitação:**
  1. Faturamento, Despesas e Lucro Comercial obedecem integralmente ao regime de caixa (`BR-006`);
  2. Todos os números da Retrospectiva *Wrapped* batem exatamente com o Dashboard e o Painel Comercial (sem transferências, ajustes ou fiados não recebidos).

### `REQ-015` — Painel de Patrimônio e Caixinhas
- **Intenção:** Oferecer visão consolidada de médio e longo prazo sobre patrimônio, reserva de segurança e evolução de cada caixinha.
- **Entradas/Saídas:** Contas e caixinhas ativas + histórico de saldos/aportes/rendimentos →
  - **Patrimônio Total Consolidado** decomposto por papel (`operational`, `bills_pocket`, `goal_pocket`, `emergency_reserve`) e **evolução patrimonial mês a mês** (6 ou 12 meses, `BR-013`);
  - **Cobertura da Reserva de Emergência:** saldo atual e meses do custo médio mensal cobertos (`BR-013`);
  - **KPIs individuais por Caixinha:** saldo atual, rendimentos registrados (exibidos em `bills_pocket` quando rendimento acumulado `> 0`) e, exclusivamente em `goal_pocket` e `emergency_reserve`, rendimento líquido projetado (próximo mês e 12 meses), média real de aportes mensais e, havendo meta optativa, progresso % + aporte mensal necessário até a data-alvo (`BR-009`);
  - **Rendimentos da Carteira (consolidado):** visão agregada contendo (a) **rendimento realizado** no mês corrente e no ano corrente (`America/Sao_Paulo`) com alternância de período (`Mês | Ano`) e decomposição por caixinha a partir de lançamentos `kind = 'yield'` (`status = 'paid'`), incluindo `bills_pocket` e preservando caixinhas arquivadas no histórico realizado (`BR-003`, `BR-013`); e (b) **projeção líquida consolidada** (**próximo mês** e **12 meses**) e decomposta exclusivamente por caixinha ativa elegível (`goal_pocket` e `emergency_reserve` com `% CDI` configurado e saldo `> 0`), utilizando a taxa CDI vigente cacheada e a alíquota regressiva de IR individual de cada caixinha (`BR-009`, `BR-013`).
- **Critérios de Aceitação:**
  1. A soma das decomposições por papel bate exatamente com o Patrimônio Total Consolidado;
  2. Os indicadores de projeção utilizam a taxa CDI oficial atualizada em base líquida (`BR-009`);
  3. Os totais consolidados de rendimento realizado (mês e ano) e de projeção líquida (mensal e 12 meses) fecham exatamente (ao centavo) com a soma das respectivas caixinhas elegíveis exibidas na decomposição, sem inflar receitas operacionais nem o *Livre para Gastar* (`BR-003`, `BR-009`, `BR-013`);
  4. `bills_pocket` entra exclusivamente no histórico realizado (`kind = 'yield'`) e **nunca** compõe a projeção consolidada da carteira; contas operacionais, arquivadas e caixinhas sem `% CDI` (ou com saldo `<= 0`) também não entram na projeção consolidada, permanecendo caixinhas arquivadas com rendimento no período contabilizadas exclusivamente no histórico realizado.

---

## 6. Notificações e Lembretes Personalizáveis

### `REQ-014` — Central de Notificações In-App e Web Push (PWA/iOS)
- **Intenção:** Manter o usuário informado proativamente com acesso global no aplicativo e mesmo com o PWA fechado.
- **Entradas/Saídas:** Preferências por tipo de alerta (ativar/desativar e antecedência em dias) → alertas in-app com marcação de lida/não lida e disparo Web Push deduplicado para dispositivos inscritos (incluindo PWA na Tela de Início do iPhone).
- **Tipos de alertas suportados no 1.0:**
  1. Despesas futuras / vencimentos próximos (personalizável);
  2. Fechamento e vencimento de faturas de cartão;
  3. Fiados a vencer ou vencidos;
  4. Receita prevista atrasada (sinalizando impacto no *Livre para Gastar*).
- **Critérios de Aceitação:**
  1. A central de notificações é acessível globalmente em qualquer tela do app com marcação de lida/não lida;
  2. O disparo agendado funciona com o app fechado via Web Push sem bloqueio indevido de autenticação/middleware e sem duplicar o mesmo alerta no mesmo dia.
