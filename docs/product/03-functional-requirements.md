---
doc_id: PRD-003
title: Requisitos Funcionais Verificáveis — Canário 1.0
status: draft
normative: true
owner_scope: product
depends_on:
  - GOV-001
  - GOV-003
  - PRD-001
  - PRD-002
last_updated: 2026-12-23
---

# Requisitos Funcionais Verificáveis (`PRD-003`)

> **Estado do documento:** Rascunho incremental (`draft`) consolidando o Movimento 4 de [`GOV-003`](../governance/requirements-engineering-protocol.md). Os requisitos abaixo especificam **intenção, entradas/saídas lógicas e critérios objetivos de aceitação**, preservando liberdade total ao **Bloco 3 (UX e Design System)** para definir layout, componentes e mecânica visual.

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

## 2. Painel Principal e Visão de Caixa

### `REQ-003` — Painel Principal: Resumo Mensal, Evolução, Radar, Taxa de Economia e Wallet de Cartões
- **Intenção:** Dar clareza imediata da saúde financeira do mês, dos próximos compromissos e dos cartões de crédito.
- **Entradas/Saídas:** Período mensal (`YYYY-MM`) →
  - Totais de **Entradas**, **Despesas** e **Balanço** (Consolidado em destaque + Previsto abaixo, `BR-002`);
  - Distribuição de **Entradas e Despesas por Categoria** + acompanhamento de **Orçamentos/Tetos**;
  - **Taxa de Economia do mês (%)** (`BR-013`);
  - **Evolução Mensal (6 ou 12 meses):** série comparativa de Entradas, Despesas e Balanço;
  - **Radar de Próximos Vencimentos:** contas e faturas próximas indicando explicitamente o estado de cobertura (*Reservado / Parcialmente reservado / Descoberto*);
  - **Cartões de Crédito em formato *wallet*:** ordenados pelo cartão com a próxima fatura a vencer primeiro (`BR-013`), exibindo data de fechamento, data de vencimento, valor da fatura atual e limite disponível *(detalhamento visual do formato wallet definido no Bloco 3)*.
- **Critérios de Aceitação:**
  1. Todos os números obedecem estritamente a `BR-002`, `BR-003` e `BR-013` (excluindo transferências e ajustes de saldo);
  2. Despesas pagas via *Caixinha de Contas* aparecem normalmente nos totais, categorias e evolução (`BR-004`);
  3. O cartão com vencimento mais próximo aparece primeiro na *wallet* com dados atualizados em tempo real;
  4. Navegar entre meses atualiza todos os indicadores sob a mesma fonte de verdade.

### `REQ-004` — Indicador "Livre para Gastar" (Fluxo Sequencial Futuro)
- **Intenção:** Informar com precisão quanto pode ser gasto hoje sem comprometer despesas futuras (inclusive na virada de mês).
- **Entradas/Saídas:** Saldos de contas operacionais + despesas pendentes/futuras (abatidas das reservas em caixinha) + receitas futuras previstas (na data mais pessimista, excluindo atrasadas) → valor **Livre para Gastar** e, quando aplicável, indicação de déficit projetado e data/evento gargalo (`BR-005`).
- **Critérios de Aceitação:**
  1. Saldos de `goal_pocket`, `emergency_reserve` e `bills_pocket` nunca inflam o valor livre;
  2. Reservar parcial ou totalmente uma despesa futura na *Caixinha de Contas* reduz imediatamente a parcela descoberta considerada no cálculo;
  3. Quando uma receita prevista ultrapassa sua data prevista sem ser marcada como recebida, ela sai automaticamente da projeção e o valor livre é recalculado na hora;
  4. Despesas no início do mês seguinte (ex.: financiamento dia 1) reduzem o valor livre caso o saldo + entradas intermediárias não sejam suficientes para cobri-las.

---

## 3. Contas, Caixinhas, Reservas e CDI

### `REQ-005` — Gestão de Contas, Transferências Atômicas e Ajustes de Saldo
- **Intenção:** Manter o retrato fiel de todas as contas operacionais e caixinhas.
- **Entradas/Saídas:** Criação/edição/arquivamento de contas por papel (`operational`, `bills_pocket`, `goal_pocket`, `emergency_reserve`), transferências entre quaisquer contas/caixinhas e ajuste manual de saldo.
- **Critérios de Aceitação:**
  1. Toda transferência gera duas pernas atômicas vinculadas (`transfer_group_id`); excluir ou editar uma perna atualiza/estorna a outra (`BR-003`);
  2. Transferências e ajustes de saldo nunca aparecem como receita, despesa ou faturamento comercial.

### `REQ-006` — Caixinha de Contas e Reserva Parcial/Total de Lançamentos Futuros
- **Intenção:** Permitir separar dinheiro para contas futuras e faturas sem marcá-las como pagas.
- **Entradas/Saídas:** Seleção de uma *Caixinha de Contas* (`bills_pocket`) + despesa pendente (ou fatura) + valor a reservar (parcial ou integral) → atualização do estado (`unreserved` | `partially_reserved` | `reserved`) e do saldo disponível para reservar na caixinha (`BR-004`).
- **Critérios de Aceitação:**
  1. O usuário consegue marcar uma fatura ou despesa como *Reservada (100%)* ou *Parcialmente reservada (R\$ X de R\$ Y)* mantendo `status = 'pending'`;
  2. O sistema impede que a soma de reservas ativas ultrapasse o saldo atual da `bills_pocket`;
  3. Ao quitar a despesa/fatura usando a `bills_pocket`, a reserva é consumida atomicamente, o saldo da caixinha baixa e a despesa entra como consolidada no mês.

### `REQ-007` — Caixinhas de Meta e Caixinha de Reserva de Emergência (CDI Automático, Metas Optativas e Rendimentos Manuais)
- **Intenção:** Gerir separadamente a **Caixinha de Reserva de Emergência** (`emergency_reserve`) e as **Caixinhas de Meta** (`goal_pocket`), acompanhando evolução patrimonial, projeções de rendimento líquido e ritmo de aportes.
- **Entradas/Saídas:** Papel explícito (`emergency_reserve` ou `goal_pocket`), configuração de `% do CDI` (ex.: `100%`, `115%`, `120%`), meta optativa (`target_amount`, `target_date` ou referência de meses de custo de vida na Reserva de Emergência) e ação de lançamento manual de rendimento (por valor rendido ou por saldo atual informado do banco).
- **Critérios de Aceitação:**
  1. O sistema usa automaticamente a taxa CDI oficial vigente (com fallback seguro em cache) sem exigir digitação manual da taxa base (`BR-009`);
  2. Exibe projeção de rendimento em **base líquida estimada** e a **média real de aportes mensais** da caixinha;
  3. Quando a meta optativa estiver definida, calcula quanto guardar por mês até a data-alvo já considerando o rendimento líquido composto;
  4. Lançar rendimento aceita tanto "valor que rendeu" quanto "saldo atual no banco" (calculando a diferença automaticamente) e atualiza o saldo da caixinha sem alterar o Livre para Gastar.

---

## 4. Cartões, Extrato, Recorrências, Categorias e Orçamentos

### `REQ-008` — Cartões de Crédito, Parcelamentos e Faturas
- **Intenção:** Controlar limite, compras à vista/parceladas e pagamentos integrais ou parciais de fatura sem falhas de ciclo.
- **Entradas/Saídas:** Cadastro de cartão (`closing_day`, `due_day`, limite), lançamentos de crédito à vista/parcelados, visualização de faturas por competência e pagamento integral/parcial (`BR-008`).
- **Critérios de Aceitação:**
  1. Alterar `due_day` do cartão não oculta compras de ciclos anteriores;
  2. Pagamento integral quita apenas itens pendentes, preservando `paid_at` e `account_id` de itens já pagos;
  3. Pagamento parcial opera atomicamente e permite estorno consistente;
  4. Faturas podem receber reservas parciais ou totais vinculadas a uma *Caixinha de Contas* (`REQ-006`).

### `REQ-009` — Extrato Unificado de Transações e Exportação
- **Intenção:** Oferecer um único fluxo consistente para criar, editar, quitar, filtrar, excluir e exportar lançamentos.
- **Entradas/Saídas:** Lançamentos (`income`, `expense`, `transfer`, `balance_adjustment`, `yield`), filtros (período, conta, categoria, escopo, status, busca textual) e exportação (PDF, XLSX, CSV).
- **Critérios de Aceitação:**
  1. Existe um único modelo de criação/edição com as mesmas capacidades e validações em mobile e desktop (eliminando `AUD-UX-008`);
  2. Excluir lançamento parcelado oferece cancelamento explícito seguro (fechar o diálogo nunca exclui nada — eliminando `AUD-UX-018`);
  3. Editar observações (`notes`) ou escopo (`personal`/`business`) nunca apaga ou corrompe o outro campo.

### `REQ-010` — Recorrências, Data Pessimista e Regras de Distribuição de Entradas
- **Intenção:** Automatizar contas fixas e transformar o recebimento de entradas recorrentes em um plano rápido de separação de dinheiro.
- **Entradas/Saídas:** Recorrências mensais/anuais (`income` ou `expense`); para entradas recorrentes, `pessimistic_day` e `allocation_rules` (em valor fixo ou `%`, apontando para caixinhas e/ou vinculadas a despesas recorrentes).
- **Critérios de Aceitação:**
  1. Ao confirmar o recebimento de uma entrada recorrente com regras configuradas, o sistema apresenta as transferências e reservas sugeridas para execução confirmada pelo usuário (`BR-010`);
  2. Alterar uma recorrência propaga mudanças apenas a lançamentos futuros `pending`, jamais sobrescrevendo histórico `paid` (`BR-011`).

### `REQ-011` — Categorias e Orçamentos/Tetos (Entradas e Saídas)
- **Intenção:** Classificar movimentações e acompanhar metas/tetos de entradas e saídas em valor ou percentual.
- **Entradas/Saídas:** CRUD de categorias (`personal` | `business`; `income` | `expense` | `both`) e definição de orçamentos/tetos por categoria/escopo em valor fixo ou `%` (`BR-010`).
- **Critérios de Aceitação:**
  1. Categorias do tipo `both` são aceitas tanto em entradas quanto em saídas;
  2. O progresso do orçamento/teto reflete em tempo real o consolidado e o previsto do mês.

---

## 5. Camada Comercial Enxuta e Fiados

### `REQ-012` — Catálogo Simples, Clientes, Vendas/Atendimentos e Fiados
- **Intenção:** Registrar receitas comerciais e vendas a prazo com o mínimo de atrito.
- **Entradas/Saídas:** Catálogo (`product`/`service` + preço padrão, sem estoque/peças), clientes (cadastro simples + histórico completo), registro e edição de vendas (à vista ou fiado) e registro/estorno de amortizações de fiado.
- **Critérios de Aceitação:**
  1. Vendas podem ser editadas após criadas com validação atômica de integridade contra valores já amortizados (`BR-007`);
  2. A ficha do cliente exibe todo o histórico de vendas, fiados em aberto e faturamento acumulado;
  3. Não existem telas ou campos de estoque, peças por serviço, clube de assinaturas, radar de retorno, selo VIP ou WhatsApp.

### `REQ-013` — Painel Comercial (Raio-X Enxuto) e Retrospectiva Mensal
- **Intenção:** Entregar inteligência comercial clara e fechamento mensal 100% consistente com o caixa.
- **Entradas/Saídas:** Período selecionado →
  - **Faturamento Comercial** e **% de participação** nas entradas totais (com evolução mensal);
  - **Comparativo com o período anterior** (variação % de faturamento e quantidade de atendimentos, `BR-013`);
  - **Ticket Médio**;
  - **Resumo de Fiados:** total a receber em aberto vs. total vencido;
  - **Produtos e Serviços mais vendidos** (por valor e quantidade);
  - **Faturamento por Cliente** e **Top Clientes**;
  - **Retrospectiva Mensal**.
- **Critérios de Aceitação:**
  1. Faturamento comercial soma vendas à vista + amortizações de fiado pagas + receitas manuais marcadas com escopo `business` (`BR-006`);
  2. Todos os números da Retrospectiva Mensal batem exatamente com o resumo mensal e o Painel Comercial (sem transferências, ajustes ou fiados não recebidos).

### `REQ-015` — Painel de Patrimônio e Caixinhas
- **Intenção:** Oferecer visão consolidada de médio e longo prazo sobre patrimônio, reserva de segurança e evolução de cada caixinha.
- **Entradas/Saídas:** Contas e caixinhas ativas + histórico de saldos/aportes/rendimentos →
  - **Patrimônio Total Consolidado** decomposto por papel (Operacional, Caixinha de Contas, Caixinhas de Meta, Reserva de Emergência) e **evolução patrimonial mês a mês** (`BR-013`);
  - **Cobertura da Reserva de Emergência:** saldo atual e quantos meses do custo médio mensal ela cobre (`BR-013`);
  - **KPIs individuais por Caixinha:** saldo atual, total de rendimentos já registrados, rendimento líquido projetado (próximo mês e 12 meses), média real de aportes mensais e, quando houver meta optativa, progresso % + aporte mensal necessário até a data-alvo (`BR-009`).
- **Critérios de Aceitação:**
  1. A soma das decomposições por papel bate exatamente com o Patrimônio Total Consolidado;
  2. Os indicadores de projeção utilizam a taxa CDI oficial atualizada em base líquida (`BR-009`).

---

## 6. Notificações e Lembretes Personalizáveis

### `REQ-014` — Central de Notificações In-App e Web Push (PWA/iOS)
- **Intenção:** Manter o usuário informado proativamente no topo do app e mesmo com o PWA fechado.
- **Entradas/Saídas:** Preferências por tipo de alerta (ativar/desativar e antecedência em dias) → geração de alertas in-app e disparo Web Push para dispositivos inscritos (incluindo PWA instalado na Tela de Início do iPhone).
- **Tipos de alertas suportados no 1.0:**
  1. Despesas futuras / vencimentos próximos (personalizável);
  2. Fechamento e vencimento de faturas de cartão;
  3. Fiados a vencer ou vencidos;
  4. Receita prevista atrasada (sinalizando impacto no *Livre para Gastar*).
- **Critérios de Aceitação:**
  1. Notificações aparecem no topo do aplicativo com marcação de lida/não lida;
  2. O disparo agendado funciona com o app fechado via Web Push sem bloqueio indevido de autenticação/middleware (corrigindo `AUD-DOM-041`).
