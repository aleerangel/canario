---
doc_id: PRD-002
title: Domínio, Linguagem Ubíqua e Regras Contábeis Canônicas — Canário 1.0
status: approved
normative: true
owner_scope: product
depends_on:
  - GOV-001
  - GOV-003
  - PRD-001
last_updated: 2026-12-30
---

# Domínio, Linguagem Ubíqua e Regras Contábeis Canônicas (`PRD-002`)

> **Estado do documento:** Especificação normativa aprovada (`approved`) consolidando o Movimento 3 de [`GOV-003`](../governance/requirements-engineering-protocol.md) após validação final do decisor humano.

---

## 1. Linguagem Ubíqua (Glossário Canônico)

| Termo Oficial | Definição Canônica no Canário 1.0 |
| :--- | :--- |
| **Conta Operacional** | Conta de uso corrente (`checking` ou `wallet`) cujo saldo compõe o dinheiro disponível para o cálculo do **Livre para Gastar**. |
| **Caixinha de Contas** | Conta dedicada a separar dinheiro para pagamento de despesas futuras e faturas (`bills_pocket`), com suporte opcional a rendimento em `% do CDI` (sem metas). Seu saldo não entra no Livre para Gastar, mas reduz a parcela descoberta das despesas vinculadas a ela. |
| **Caixinha de Meta** | Conta dedicada a objetivos financeiros específicos (ex.: Casamento) (`goal_pocket`), com rendimento em % do CDI e meta optativa (valor-alvo e prazo). Seu saldo é patrimônio protegido e nunca entra no Livre para Gastar. |
| **Caixinha de Reserva de Emergência** | Conta dedicada exclusivamente ao colchão de segurança financeira (`emergency_reserve`), com rendimento em % do CDI e meta optativa (valor-alvo ou referência de meses de custo de vida). Seu saldo é patrimônio protegido e nunca entra no Livre para Gastar. |
| **Lançamento (Transação)** | Registro financeiro atômico tipado explicitamente por natureza (`income`, `expense`, `refund`, `transfer`, `balance_adjustment`, `yield`) e escopo (`personal` ou `business`), nunca dependendo de tags textuais em observações (`notes`). |
| **Estorno / Reembolso (`refund`)** | Entrada de valor que reverte ou abate uma despesa (em conta corrente ou como crédito em fatura de cartão), reduzindo o total líquido da despesa/categoria sem inflar receitas nem Taxa de Economia. |
| **Reserva de Despesa** | Alocação explícita de parte ou totalidade do saldo de uma *Caixinha de Contas* para cobrir uma despesa futura ou fatura de cartão, sem marcá-la como paga. |
| **Livre para Gastar** | Maior valor que pode ser gasto hoje sem deixar o saldo operacional negativo em nenhum ponto futuro da linha do tempo de receitas confiáveis e despesas previstas. |
| **Consolidado vs. Previsto** | **Consolidado** considera apenas movimentações efetivamente pagas/recebidas (`paid_at`) no período; **Previsto** soma o consolidado aos lançamentos pendentes do período (`due_date`). |
| **Venda / Atendimento** | Registro comercial vinculado a um cliente e a um ou mais itens do catálogo (produtos/serviços), podendo ser quitado à vista ou a prazo (**Fiado**). |
| **Amortização de Fiado** | Recebimento parcial ou total vinculado a uma venda a prazo, gerando entrada real de caixa na data do pagamento. |

---

## 2. Entidades Conceituais e Máquinas de Estado

1. **`Account` (Conta / Caixinha):**
   - `role`: `operational` | `bills_pocket` | `goal_pocket` | `emergency_reserve`.
   - Para `bills_pocket`: suporte **opcional** a `cdi_percent` (padrão nulo quando não informado) e histórico de rendimentos, **sem** campos de meta (`target_amount`, `target_date`).
   - Para `goal_pocket` e `emergency_reserve`: suporte a `cdi_percent` (ex.: `100`, `115`, `120`), meta optativa (`target_amount`, `target_date`) e histórico de aportes/rendimentos.
2. **`Transaction` (Lançamento):**
   - `kind`: `income` | `expense` | `refund` | `transfer` | `balance_adjustment` | `yield`.
   - `scope`: `personal` | `business` (obrigatório e explícito).
   - `status`: `pending` | `paid` (com `paid_at` obrigatório quando `paid`).
   - Relacionamentos estruturais opcionais: `account_id`, `transfer_group_id`, `category_id`, `credit_card_id`, `invoice_id`, `recurrence_id`, `installment_group_id`, `sale_id`, `sale_amortization_id`.
3. **`ExpenseReservation` (Reserva em Caixinha de Contas):**
   - Vincula uma `bills_pocket` a uma despesa pendente (ou fatura de cartão) com `reserved_amount > 0`.
   - Estado derivado na despesa/fatura: `unreserved` (`0`), `partially_reserved` (`0 < reserved < total`), `reserved` (`reserved = total`).
4. **`CreditCard`, `CreditCardInvoice` e `InvoicePayment` (Cartão, Fatura e Pagamento):**
   - Fatura como entidade/ciclo explícito (`YYYY-MM` + cartão), eliminando agrupamento frágil por igualdade de `due_date`.
   - Estados da fatura: `open` | `closed` | `partially_paid` | `paid`.
   - Suporte tanto a quitação de itens específicos quanto a **pagamento parcial genérico** vinculado estruturalmente à fatura (`InvoicePayment`).
5. **`Recurrence` (Recorrência / Conta Fixa):**
   - `kind`: `income` | `expense`; `frequency`: `monthly` | `yearly`; `active`: booleano.
   - Para receitas recorrentes: `expected_day` e `pessimistic_day` + `allocation_rules` (regras em valor fixo ou `%`, apontando para caixinhas e/ou vinculadas a despesas recorrentes).
6. **`Category` e `Budget` (Categoria, Teto de Despesa e Meta de Dinheiro Guardado):**
   - `Category` com `type`: `income` | `expense` | `both` e `scope`: `personal` | `business`.
   - `Budget`:
     - **Teto de Despesa** (por categoria ou escopo): em valor fixo (R\$) ou `%` da **Receita Mensal Prevista**;
     - **Meta de Dinheiro Guardado** (aportes em caixinhas de meta/reserva): em valor fixo (R\$) ou `%` da **Receita Mensal Prevista**;
     - Repete-se automaticamente todos os meses até ser editado pelo usuário.
7. **`CatalogItem`, `Client`, `Sale` e `SaleAmortization` (Comercial Enxuto):**
   - `CatalogItem`: `name`, `item_type` (`product` | `service`), `default_price`, `active`.
   - `Client`: `name`, `phone` (opcional), `notes` (opcional), histórico completo de vendas e fiados.
   - `Sale`: `status` (`paid` | `partially_paid` | `pending`), `total_amount`, `paid_amount`, `remaining_amount`, `due_date` (quando fiado), lista de itens.
8. **`NotificationPreference` e `Notification`:**
   - Preferências personalizáveis por tipo de alerta, antecedência em dias e canal (in-app e Web Push).

---

## 3. Regras e Fórmulas Contábeis Canônicas (`BR-*`)

### `BR-001` — Precisão Monetária e Fuso Horário Canônico
- Todos os cálculos monetários usam precisão decimal exata (centavos inteiros ou `NUMERIC(14,2)`), nunca aritmética flutuante binária sem arredondamento controlado.
- O fuso horário canônico para corte de dia, mês, vencimento e atraso é `America/Sao_Paulo` em todas as consultas, relatórios e notificações (proibido filtrar timestamps `paid_at` com datas nuas `YYYY-MM-DD` em UTC).

### `BR-002` — Regime de Caixa Estrito, Data Efetiva e Consolidado vs. Previsto
- **Confirmação obrigatória no caixa:** nenhuma entrada ou saída prevista consolida automaticamente ao atingir o vencimento; permanece `pending` (e aparece como **atrasada** após `due_date < hoje`) até confirmação explícita do pagamento/recebimento pelo usuário.
- **Saldo atual de qualquer conta:** `initial_balance + Σ(entradas e reembolsos pagos na conta até hoje) − Σ(saídas pagas na conta até hoje)`, incluindo pernas de transferências, ajustes de saldo e rendimentos registrados.
- **Data efetiva no resumo mensal (Dashboard e Categorias):**
  - **Consolidado:** soma transações `status = 'paid'` cuja **data real de pagamento (`paid_at` em `America/Sao_Paulo`)** pertença ao mês — inclusive contas pagas adiantadas ou atrasadas e pagamentos de fatura de cartão.
  - **Previsto (Total do Mês):** `Consolidado + Σ(transações pendentes cujo due_date — ou vencimento da fatura, no caso de cartão — pertença ao mês)`.
  - **Estornos/Reembolsos (`kind = 'refund'`):** abatem o total de **Despesas** (e da categoria vinculada) no mês correspondente, nunca somando em **Entradas** nem distorcendo a Taxa de Economia.

### `BR-003` — Movimentações Internas e Neutralidade Contábil
- **Qualquer transferência** entre contas operacionais e/ou caixinhas gera duas pernas atômicas ligadas pelo mesmo `transfer_group_id` (`kind = 'transfer'`). Excluir ou editar uma perna altera/estorna a outra atomicamente.
- Transações com `kind = 'transfer'` ou `kind = 'balance_adjustment'` **nunca** entram em receitas, despesas, tetos, faturamento comercial nem na Retrospectiva Mensal.
- Transações com `kind = 'yield'` (`status = 'paid'`, rendimento de caixinha, incluindo `bills_pocket`) atualizam o saldo da caixinha e alimentam a evolução patrimonial e os agregados de **Rendimentos da Carteira** (mês e ano correntes em `America/Sao_Paulo` e decomposição por caixinha, preservando no histórico realizado caixinhas arquivadas posteriormente no período), mantendo neutralidade contábil nas receitas operacionais mensais e no *Livre para Gastar*. Em `bills_pocket`, um lançamento `kind = 'yield'` pode ser acompanhado na mesma operação atômica de uma transferência (`kind = 'transfer'`, duas pernas com `transfer_group_id`) para outra conta ou caixinha, preservando a neutralidade nas receitas operacionais (se o destino for conta `operational`, aumenta o saldo operacional e o Livre para Gastar via transferência interna, sem inflar receitas).

### `BR-004` — Semântica Contábil e Integridade das Caixinhas de Contas e Reservas
- Transferir dinheiro para uma *Caixinha de Contas* (`bills_pocket`) é movimentação interna (`BR-003`).
- Vincular uma reserva (`ExpenseReservation`) a uma despesa futura ou fatura altera somente o estado de cobertura (`unreserved` / `partially_reserved` / `reserved`), **nunca** marca o lançamento como pago.
- **Restrição de integridade e desreserva explícita:** para cada `bills_pocket`, `Σ(reservas ativas) <= saldo_atual_da_caixinha`. Saques ou transferências saindo da caixinha que violariam essa invariante devem ser **bloqueados com mensagem clara**, permitindo ao usuário **reduzir ou desfazer (desreservar)** uma pendência reservada para liberar o valor na caixinha.
- **Reequilíbrio automático em alteração de valor:** se uma despesa/fatura reservada aumentar de valor, seu estado retorna automaticamente para `partially_reserved`; se diminuir abaixo do valor reservado, o excedente é automaticamente reduzido da reserva e devolvido ao *"disponível para reservar"* **na mesma caixinha**.
- **Regra de quitação (1 conta por pagamento):** cada pagamento utiliza **uma única conta**. Ao quitar usando a `bills_pocket`, o saldo da caixinha é debitado, a reserva é consumida atomicamente e a despesa entra normalmente no Consolidado do mês. Se a despesa/fatura for quitada usando **outra conta**, a reserva correspondente na `bills_pocket` é **liberada automaticamente**.
- **Rendimento e escolha atômica de destino em `bills_pocket`:** ao lançar rendimento (`kind = 'yield'`, `BR-009`) em uma `bills_pocket`, o usuário escolhe atomicamente um de três destinos na mesma transação: (1) **manter livre na própria caixinha** (aumentando o disponível para reservar/sacar); (2) **transferir para outra conta ou caixinha ativa** (gerando `yield` + par atômico `transfer` de `BR-003`, permitido inclusive quando a caixinha estava 100% reservada, pois o saldo líquido final preserva integralmente `Σ(reservas) <= saldo_atual`); ou (3) **aplicar em `ExpenseReservation`** de uma despesa pendente ou fatura ainda não 100% reservada (criando ou incrementando a reserva em até `min(rendimento, valor_descoberto)` e mantendo eventual excedente `rendimento − valor_aplicado` livre na própria `bills_pocket`).

### `BR-005` — Fórmula Canônica do "Livre para Gastar" (Análise Sequencial de Fluxo Futuro)
O **Livre para Gastar** calcula o maior valor que pode ser gasto hoje sem comprometer nenhuma despesa futura:
1. **Ponto de partida ($S_0$):**
   $$S_0 = \sum \text{Saldo Atual}(\text{Contas Operacionais}) - \sum \text{Despesas Vencidas Descobertas}$$
   onde **Despesa Descoberta** = $\max(0,\; \text{valor\_pendente} - \text{valor\_reservado\_em\_caixinha})$.
   - Saldos de `goal_pocket`, `emergency_reserve` e `bills_pocket` **não** entram em $S_0$.
2. **Linha do tempo de eventos futuros ($t_1 \le t_2 \le \dots \le t_n$):**
   - Inclui todas as **despesas pendentes futuras** (valor descoberto > 0, incluindo faturas de cartão — contabilizadas pelo **saldo descoberto da fatura na sua `due_date`**, nunca duplicando itens individuais — e recorrências futuras projetadas) e todas as **receitas futuras confiáveis previstas** ainda não atrasadas.
   - **Exclusão de Fiados:** vendas a prazo (`Sale.remaining_amount` em aberto) **nunca entram** na projeção do *Livre para Gastar* (só impactam o saldo operacional quando efetivamente amortizadas no caixa).
   - **Data pessimista de receitas:** receitas com `pessimistic_day` entram na sua **data mais pessimista**.
   - **Regra de atraso de receitas:** se uma receita prevista tiver `data_prevista < hoje` e continuar `pending`, sai imediatamente da projeção até ser confirmada, recalculando o Livre para Gastar na hora.
   - **Ordenação conservadora no mesmo dia:** em uma mesma data $t$, despesas são processadas **antes** de receitas.
   - **Horizonte de projeção:** cobre todos os lançamentos já cadastrados e, no mínimo, os próximos **60 dias / 2 meses** de recorrências materializadas/projetadas.
3. **Cálculo sequencial e resultado:**
   - $S_i = S_{i-1} + \Delta_i$, $S_{\min} = \min(S_0, S_1, \dots, S_n)$, **Livre para Gastar** = $\max(0,\; S_{\min})$.
   - Se $S_{\min} < 0$, o valor livre é `R$ 0,00` e o sistema expõe o **déficit projetado** ($|S_{\min}|$) e a **data/evento gargalo**.

### `BR-006` — Fórmula Canônica Comercial, Fiados e Retrospectiva Mensal
- **Regime de Caixa único em 100% das telas** (Dashboard, Raio-X Comercial e Retrospectiva Mensal):
  - **Faturamento Comercial:** `Σ(vendas à vista pagas no período) + Σ(amortizações de fiado pagas no período) + Σ(receitas manuais pagas com scope = 'business' não vinculadas a venda)`.
  - **Despesas Comerciais:** `Σ(despesas líquidas pagas com scope = 'business' no período)` (já abatidos eventuais estornos `refund` comerciais).
  - **Lucro Líquido Comercial:** `Faturamento Comercial − Despesas Comerciais`.
  - Vendas a prazo (fiado) em aberto **não** entram no faturamento consolidado; seu `remaining_amount` compõe **Contas a Receber (Fiados)** e as **Entradas Previstas** na respectiva data de vencimento (sem entrar no *Livre para Gastar*, `BR-005`).
  - **Participação Comercial (%):** `Faturamento Comercial / Total de Entradas Consolidadas` (quando entradas > 0).
  - **Top Clientes e Produtos/Serviços mais vendidos:** calculados pelo **valor efetivamente recebido no caixa** no período (vendas à vista pagas + amortizações recebidas; em vendas multi-item com amortização parcial, o valor recebido é rateado proporcionalmente entre os itens da venda).
  - **Ticket Médio:** `Faturamento de Vendas Recebido no Período / Quantidade de Vendas com Recebimento no Período` (excluindo receitas manuais sem venda).
  - **Retrospectiva Mensal (*Wrapped*)** consome exatamente os mesmos agregados canônicos de `BR-002`, `BR-003` e `BR-006`.

### `BR-007` — Edição, Estorno e Integridade de Vendas e Fiados
- Vendas já lançadas **podem ser editadas** (cliente, itens, preços, data, vencimento, observações) de forma **100% atômica**:
  - Se à vista: atualiza a transação de receita vinculada atomicamente.
  - Se fiado com amortizações já pagas: permite edição desde que o novo `total_amount >= paid_amount` (caso contrário, exige estorno/ajuste prévio das amortizações excedentes), recalculando `remaining_amount` e `status` automaticamente.
- Exclusão de venda ou de amortização estorna atomicamente as transações financeiras correspondentes.

### `BR-008` — Cartões de Crédito, Parcelamentos, Pagamentos Parciais e Estornos
- Parcelamentos dividem o valor em `N` parcelas vinculadas por `installment_group_id`, alocando eventual diferença de centavos na **1ª parcela**.
- A competência da fatura de uma compra (ou recorrência no cartão) é determinada segundo `closing_day`/`due_day` e persistida na fatura (`invoice_id`), de modo que alterar `due_day` no futuro **nunca** faz compras antigas sumirem.
- **Estornos no cartão (`kind = 'refund'`):** vinculam-se à fatura como crédito, reduzindo imediatamente o saldo da fatura, o limite utilizado e a despesa líquida da categoria.
- **Quitação integral ou parcial:** o sistema suporta **quitar itens específicos** da fatura e também **pagamento parcial genérico** na fatura (`InvoicePayment`). O pagamento parcial genérico registra o valor pago na conta na data efetiva (`paid_at`) e abate o saldo restante da fatura atomicamente, sem duplicar valores ao quitar o restante. Quitação integral quita apenas o saldo/itens ainda pendentes, preservando `paid_at` e `account_id` do que já foi pago.
- Conta padrão sugerida ao quitar fatura sem informar conta é sempre uma conta `operational` (nunca `emergency_reserve` ou `goal_pocket`).

### `BR-009` — Caixinhas, CDI Automático, Metas e Rendimento Líquido
- **CDI automático e lançamento de rendimento:** aplicam-se às **Caixinhas de Meta** (`goal_pocket`), à **Caixinha de Reserva de Emergência** (`emergency_reserve`) e, de forma **opcional** (`cdi_percent` nulo por padrão, configurável pelo usuário), às **Caixinhas de Contas** (`bills_pocket`).
- O sistema mantém atualizada automaticamente a **taxa CDI anual oficial vigente** (com cache persistente como fallback em caso de indisponibilidade externa).
- **Projeção de rendimento líquido:** aplica-se **exclusivamente** às caixinhas de acumulação/reserva (**`goal_pocket`** e **`emergency_reserve`**) ativas com `cdi_percent` configurado e saldo `> 0`, aplicando o percentual do CDI sobre a taxa vigente já descontando a **alíquota regressiva estimada de IR conforme o prazo restante até `target_date`** (≤180 dias: `22,5%`; 181–360 dias: `20%`; 361–720 dias: `17,5%`; >720 dias: `15%`; fallback conservador de `22,5%` quando não houver `target_date`). **`bills_pocket` não entra em projeções de rendimento** (individuais nem consolidadas) por possuir saldo volátil de curto prazo destinado ao pagamento de despesas/faturas, mantendo `% CDI` opcional informativo e lançamento manual `kind = 'yield'`. A **projeção de rendimento líquido consolidada da carteira** (próximo mês e 12 meses) é a soma exata em centavos das projeções líquidas individuais de `goal_pocket` e `emergency_reserve` ativas com `% CDI` configurado e saldo `> 0` (desconsiderando `operational`, `bills_pocket`, arquivadas e caixinhas sem `% CDI` ou com saldo `<= 0`), preservando individualmente a alíquota regressiva de IR de cada caixinha.
- **Meta optativa (exclusiva de `goal_pocket` e `emergency_reserve`):** quando `target_amount` (e opcionalmente `target_date`) estiverem preenchidos — ou referência de meses de custo de vida na Reserva de Emergência —, o sistema calcula o progresso, a **média real de aportes mensais** e, havendo prazo definido, o **aporte mensal necessário** considerando juros compostos à taxa líquida projetada.
- **Atualização do saldo efetivo:** ocorre **exclusivamente por lançamento manual** (aportes, resgates ou ação **"Lançar Rendimento"**, disponível inclusive em `bills_pocket` mesmo sem `% CDI` configurado). Ao lançar rendimento, o usuário pode informar:
  1. O **valor exato que rendeu** no período (`> 0`); **ou**
  2. O **saldo atual exibido no banco**, calculando `rendimento = saldo_informado − saldo_atual_no_app`. Se `saldo_informado < saldo_atual_no_app`, o sistema **bloqueia** o lançamento de rendimento e orienta o usuário a registrar um **resgate** ou **ajuste de saldo**.
  - Em `bills_pocket`, o lançamento de rendimento suporta adicionalmente a escolha atômica de destino definida em `BR-004` (`keep_in_pocket`, `transfer` ou `apply_reservation`).

### `BR-010` — Tetos de Despesa, Metas de Dinheiro Guardado e Distribuição de Entradas Recorrentes
- **Tetos de Despesa:** definíveis por categoria ou escopo em valor fixo (R\$) ou `%` da **Receita Mensal Prevista**; repetem-se automaticamente todo mês até edição.
- **Metas de Dinheiro Guardado:** metas mensais de aportes em caixinhas (`goal_pocket` / `emergency_reserve`) em valor fixo (R\$) ou `%` da **Receita Mensal Prevista**; repetem-se automaticamente todo mês até edição.
- **Distribuição de entradas recorrentes:** entradas recorrentes suportam `allocation_rules` em valor fixo ou `%`, podendo apontar para caixinhas e/ou vincular a despesas recorrentes específicas. Ao confirmar o recebimento da entrada, o sistema apresenta as transferências/reservas sugeridas para confirmação explícita do usuário (sem débito silencioso).

### `BR-011` — Ciclo de Vida e Propagação de Alterações em Recorrências
- O sistema projeta e materializa lançamentos pendentes de recorrências ativas com horizonte mínimo de **60 dias / 2 meses à frente**.
- Editar uma recorrência (`amount`, `due_day`, `category_id`, `description`, `account_id`, `pessimistic_day`) atualiza apenas lançamentos futuros ainda **pendentes** (`status = 'pending'`), **nunca** sobrescrevendo histórico já pago (`status = 'paid'`).
- **Pausar (`active = false`) ou excluir** uma recorrência remove automaticamente seus lançamentos futuros ainda `pending`, preservando 100% do histórico já `paid`.

### `BR-012` — Idempotência e Proteção Contra Duplicidade
- Toda operação financeira de escrita (inclusive confirmações rápidas, ações em lote e sincronizações offline) deve ser protegida contra submissões duplicadas (chave de idempotência + bloqueio de reenvio enquanto em processamento), garantindo que cliques repetidos ou retentativas de rede nunca gerem registros idênticos.

### `BR-013` — Fórmulas Canônicas de KPIs dos Painéis (Caixa, Patrimônio, Cartões e Comercial)
- **Taxa de Economia do Mês (%):** `(Entradas Consolidadas − Despesas Líquidas Consolidadas) / Entradas Consolidadas × 100` (indisponível/neutra quando `Entradas Consolidadas = 0`).
- **Patrimônio Total Consolidado:** `Σ(Contas Operacionais) + Σ(Caixinhas de Contas) + Σ(Caixinhas de Meta) + Σ(Reserva de Emergência)`, decomposto por papel de conta e em série histórica mensal.
- **Cobertura da Reserva de Emergência (meses):** `Saldo da Caixinha de Reserva de Emergência / Custo Médio Mensal de Despesas Consolidadas` (média dos meses recentes consolidados com despesas > 0, ou referência configurada pelo usuário).
- **Ordenação da Wallet de Cartões:** cartões ativos ordenados de forma crescente pela data de vencimento da próxima fatura em aberto/fechada não quitada (exibindo fechamento, vencimento, valor da fatura e limite disponível).
- **Comparativo Comercial (% vs. período anterior):** `((Valor_Atual − Valor_Anterior) / Valor_Anterior) × 100` para faturamento, lucro líquido e quantidade de vendas (sinalizando ausência de base quando `Valor_Anterior = 0`).
- **Rendimentos Realizados da Carteira (Mês e Ano em `America/Sao_Paulo`):** `Σ(amount_cents)` de transações com `kind = 'yield'`, `status = 'paid'` e `account_id IS NOT NULL` cuja data efetiva (`paid_date` em `America/Sao_Paulo`) pertença ao mês corrente (`YYYY-MM-01`..último dia do mês) ou ao ano corrente (`YYYY-01-01`..`YYYY-12-31`), decompostos por caixinha. Caixinhas arquivadas após receberem rendimento no período permanecem contabilizadas no histórico realizado (mantendo neutralidade nas receitas operacionais e no *Livre para Gastar*, `BR-003`).
- **Projeção Líquida Consolidada da Carteira (Mensal e 12 meses):** soma exata em centavos das projeções líquidas individuais (`próximo mês` e `12 meses`, `BR-009`) das caixinhas ativas elegíveis (`goal_pocket` e `emergency_reserve` com `% CDI` configurado e saldo `> 0`; excluindo `bills_pocket`, `operational` e arquivadas), garantindo paridade exata entre o total consolidado e a soma das caixinhas.
