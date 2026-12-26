---
doc_id: PRD-002
title: Domínio, Linguagem Ubíqua e Regras Contábeis Canônicas — Canário 1.0
status: draft
normative: true
owner_scope: product
depends_on:
  - GOV-001
  - GOV-003
  - PRD-001
last_updated: 2026-12-23
---

# Domínio, Linguagem Ubíqua e Regras Contábeis Canônicas (`PRD-002`)

> **Estado do documento:** Rascunho incremental (`draft`) consolidando o Movimento 3 de [`GOV-003`](../governance/requirements-engineering-protocol.md). Elimina todas as contradições contábeis observadas no legado (`AUD-DOM-027` a `AUD-DOM-038`).

---

## 1. Linguagem Ubíqua (Glossário Canônico)

| Termo Oficial | Definição Canônica no Canário 1.0 |
| :--- | :--- |
| **Conta Operacional** | Conta de uso corrente (`checking` ou `wallet`) cujo saldo compõe o dinheiro disponível para o cálculo do **Livre para Gastar**. |
| **Caixinha de Contas** | Conta dedicada a separar dinheiro para pagamento de despesas futuras e faturas (`bills_pocket`). Seu saldo não entra no Livre para Gastar, mas reduz a parcela descoberta das despesas vinculadas a ela. |
| **Caixinha de Meta** | Conta dedicada a objetivos financeiros específicos (ex.: Casamento) (`goal_pocket`), com rendimento em % do CDI e meta optativa (valor-alvo e prazo). Seu saldo é patrimônio protegido e nunca entra no Livre para Gastar. |
| **Caixinha de Reserva de Emergência** | Conta dedicada exclusivamente ao colchão de segurança financeira (`emergency_reserve`), com rendimento em % do CDI e meta optativa (valor-alvo ou referência de meses de custo de vida). Seu saldo é patrimônio protegido e nunca entra no Livre para Gastar. |
| **Lançamento (Transação)** | Registro financeiro atômico tipado explicitamente por natureza (`income`, `expense`, `transfer`, `balance_adjustment`, `yield`) e escopo (`personal` ou `business`), nunca dependendo de tags textuais em observações (`notes`). |
| **Reserva de Despesa** | Alocação explícita de parte ou totalidade do saldo de uma *Caixinha de Contas* para cobrir uma despesa futura ou fatura de cartão, sem marcá-la como paga. |
| **Livre para Gastar** | Maior valor que pode ser gasto hoje sem deixar o saldo operacional negativo em nenhum ponto futuro da linha do tempo de receitas e despesas previstas. |
| **Consolidado vs. Previsto** | **Consolidado** considera apenas movimentações efetivamente pagas/recebidas no período; **Previsto** soma o consolidado aos lançamentos pendentes do período. |
| **Venda / Atendimento** | Registro comercial vinculado a um cliente e a um ou mais itens do catálogo (produtos/serviços), podendo ser quitado à vista ou a prazo (**Fiado**). |
| **Amortização de Fiado** | Recebimento parcial ou total vinculado a uma venda a prazo, gerando entrada real de caixa na data do pagamento. |

---

## 2. Entidades Conceituais e Máquinas de Estado

1. **`Account` (Conta / Caixinha):**
   - `role`: `operational` | `bills_pocket` | `goal_pocket` | `emergency_reserve`.
   - Para `goal_pocket` e `emergency_reserve`: suporte a `cdi_percent` (ex.: `100`, `115`, `120`), meta optativa (`target_amount`, `target_date`) e histórico de aportes/rendimentos.
2. **`Transaction` (Lançamento):**
   - `kind`: `income` | `expense` | `transfer` | `balance_adjustment` | `yield`.
   - `scope`: `personal` | `business` (obrigatório e explícito).
   - `status`: `pending` | `paid` (com `paid_at` obrigatório quando `paid`).
   - Relacionamentos estruturais opcionais: `account_id`, `transfer_group_id`, `category_id`, `credit_card_id`, `invoice_id`, `recurrence_id`, `installment_group_id`, `sale_id`, `sale_amortization_id`.
3. **`ExpenseReservation` (Reserva em Caixinha de Contas):**
   - Vincula uma `bills_pocket` a uma despesa pendente (ou fatura de cartão) com `reserved_amount > 0`.
   - Estado derivado na despesa/fatura:
     - `unreserved`: `reserved_amount = 0`;
     - `partially_reserved`: `0 < reserved_amount < total_amount`;
     - `reserved`: `reserved_amount = total_amount`.
4. **`CreditCard` e `CreditCardInvoice` (Cartão e Fatura):**
   - Fatura como entidade/ciclo explícito (vinculada por competência `YYYY-MM` + cartão), eliminando agrupamento frágil por igualdade estrita de `due_date`.
   - Estados da fatura: `open` | `closed` | `partially_paid` | `paid`.
5. **`Recurrence` (Recorrência / Conta Fixa):**
   - `kind`: `income` | `expense`; `frequency`: `monthly` | `yearly`; `active`: booleano.
   - Para receitas recorrentes: `expected_day` e `pessimistic_day` (data mais pessimista usada no Livre para Gastar) + `allocation_rules` (lista de regras em valor fixo ou `%`, podendo apontar para uma caixinha e/ou vincular a uma despesa recorrente específica).
6. **`Category` e `Budget` (Categoria e Orçamento/Meta):**
   - `Category` com `type`: `income` | `expense` | `both` e `scope`: `personal` | `business`.
   - `Budget` aplicável a entradas ou saídas, definível em **valor fixo** ou **percentual** (ex.: `%` da receita mensal prevista/consolidada).
7. **`CatalogItem`, `Client`, `Sale` e `SaleAmortization` (Comercial Enxuto):**
   - `CatalogItem`: `name`, `item_type` (`product` | `service`), `default_price`, `active`.
   - `Client`: `name`, `phone` (opcional), `notes` (opcional), histórico completo de vendas e fiados.
   - `Sale`: `status` (`paid` | `partially_paid` | `pending`), `total_amount`, `paid_amount`, `remaining_amount`, `due_date` (quando fiado), lista de itens.
8. **`NotificationPreference` e `Notification`:**
   - Preferências personalizáveis (ex.: dias de antecedência para despesas futuras, faturas, fiados a vencer, horário/canal in-app e Web Push).

---

## 3. Regras e Fórmulas Contábeis Canônicas (`BR-*`)

### `BR-001` — Precisão Monetária e Fuso Horário Canônico
- Todos os cálculos monetários usam precisão decimal exata (centavos inteiros ou decimal fixo `NUMERIC(14,2)`), nunca aritmética flutuante binária sem arredondamento controlado.
- O fuso horário canônico para corte de dia, mês, vencimento e atraso é `America/Sao_Paulo` em todas as consultas, relatórios e notificações (proibido filtrar timestamps `paid_at` com strings nuas `YYYY-MM-DD` em UTC).

### `BR-002` — Regime de Caixa, Saldo Atual e Consolidado vs. Previsto
- **Saldo atual de qualquer conta:** `initial_balance + Σ(entradas pagas na conta até hoje) − Σ(saídas pagas na conta até hoje)`, incluindo pernas de transferências, ajustes de saldo e rendimentos efetivamente registrados.
- **No resumo mensal (Dashboard e Categorias):**
  - **Consolidado:** soma exclusivamente transações `kind IN ('income', 'expense')` com `status = 'paid'` cuja data efetiva pertença ao mês.
  - **Previsto (Total do Mês):** `Consolidado + Σ(transações pendentes do mês)` para entradas e despesas, e `Balanço Previsto = Entradas Previstas − Despesas Previstas`.

### `BR-003` — Movimentações Internas e Neutralidade Contábil
- **Qualquer transferência** entre contas operacionais e/ou caixinhas gera duas pernas atômicas ligadas pelo mesmo `transfer_group_id` (`kind = 'transfer'`). Excluir ou editar uma perna altera/estorna a outra atomicamente.
- Transações com `kind = 'transfer'` ou `kind = 'balance_adjustment'` **nunca** entram em receitas, despesas, orçamentos, faturamento comercial nem na Retrospectiva Mensal.
- Transações com `kind = 'yield'` (rendimento de caixinha) atualizam o saldo da caixinha e compõem a evolução patrimonial/rendimentos da caixinha, sem inflar a receita operacional mensal nem o Livre para Gastar.

### `BR-004` — Semântica Contábil das Caixinhas de Contas e Reservas
- Transferir dinheiro para uma *Caixinha de Contas* (`bills_pocket`) é movimentação interna (`BR-003`).
- Vincular uma reserva (`ExpenseReservation`) a uma despesa futura ou fatura altera somente o estado de cobertura (`unreserved` / `partially_reserved` / `reserved`), **nunca** marca o lançamento como pago.
- **Restrição de integridade:** para cada `bills_pocket`, `Σ(reservas ativas vinculadas a lançamentos pendentes) <= saldo_atual_da_caixinha`. O excedente não vinculado é exibido como *"disponível para reservar na caixinha"*.
- **Quitação:** ao pagar uma despesa (ou fatura) usando a `bills_pocket`, o saldo da caixinha é debitado, a reserva correspondente é consumida/encerrada e a despesa entra **normalmente** nos totais consolidados e gráficos de despesas do mês (eliminando `AUD-DOM-028`).

### `BR-005` — Fórmula Canônica do "Livre para Gastar" (Análise Sequencial de Fluxo Futuro)
O **Livre para Gastar** calcula o maior valor que pode ser gasto hoje sem comprometer nenhuma despesa futura, sem usar janela fixa arbitrária:
1. **Ponto de partida ($S_0$):**
   $$S_0 = \sum \text{Saldo Atual}(\text{Contas Operacionais}) - \sum \text{Despesas Vencidas Descobertas}$$
   onde **Despesa Descoberta** = $\max(0,\; \text{valor\_pendente} - \text{valor\_reservado\_em\_caixinha})$.
   - Saldos de `goal_pocket`, `emergency_reserve` e `bills_pocket` **não** entram em $S_0$.
2. **Linha do tempo de eventos futuros ($t_1 \le t_2 \le \dots \le t_n$):**
   - Inclui todas as **despesas pendentes futuras** (valor descoberto > 0, incluindo faturas em aberto/fechadas e recorrências futuras projetadas) e todas as **receitas futuras previstas** ainda não atrasadas.
   - **Data pessimista de receitas:** receitas com `pessimistic_day` (ou data prevista) entram na sua **data mais pessimista**.
   - **Regra de atraso de receitas:** se uma receita prevista tiver `data_prevista < hoje` e continuar `pending`, ela é **removida imediatamente da projeção** até ser efetivamente recebida, recalculando o Livre para Gastar na hora.
   - **Ordenação conservadora no mesmo dia:** em uma mesma data $t$, despesas são processadas **antes** de receitas.
   - **Horizonte de projeção de recorrências:** projeta os eventos futuros abrangendo todos os lançamentos já cadastrados e, no mínimo, os próximos ciclos completos de recorrências (padrão: próximos 60 dias ou até o último evento futuro relevante, garantindo que viradas de mês como financiamento no dia 1 sejam sempre avaliadas sequencialmente entre recebimentos).
3. **Cálculo sequencial e resultado:**
   - Para cada evento $i$, calcula-se o saldo projetado $S_i = S_{i-1} + \Delta_i$ (onde $\Delta_i < 0$ para despesa descoberta e $\Delta_i > 0$ para receita futura).
   - Seja $S_{\min} = \min(S_0, S_1, \dots, S_n)$.
   - **Livre para Gastar:** $\max(0,\; S_{\min})$.
   - Se $S_{\min} < 0$, o valor livre é `R$ 0,00` e o sistema expõe o **déficit projetado** ($|S_{\min}|$) e a **data/evento gargalo** em que o caixa ficaria descoberto.

### `BR-006` — Fórmula Canônica de Faturamento Comercial, Fiados e Retrospectiva Mensal
- **Regime de Caixa único em 100% das telas** (Dashboard, Raio-X Comercial e Retrospectiva Mensal):
  - **Faturamento Comercial do Período** = `Σ(vendas à vista pagas no período) + Σ(amortizações de fiado pagas no período) + Σ(receitas manuais pagas com scope = 'business' não vinculadas a venda)`.
  - Vendas a prazo (fiado) em aberto **não** entram no faturamento consolidado; seu `remaining_amount` compõe **Contas a Receber (Fiados)** e as **Entradas Previstas** na respectiva data de vencimento.
  - **Participação Comercial (%)** = `Faturamento Comercial / Total de Entradas Consolidadas` (quando entradas > 0).
  - **Ticket Médio** = `Σ(valor total das vendas concluídas/ativas no período) / quantidade de vendas no período` (explicitando na visão comercial o critério por vendas realizadas no período).
  - **Retrospectiva Mensal** consome exatamente os mesmos agregados canônicos de `BR-002`, `BR-003` e `BR-006`.

### `BR-007` — Edição, Estorno e Integridade de Vendas e Fiados
- Vendas já lançadas **podem ser editadas** (cliente, itens, preços, data, vencimento, observações) de forma **100% atômica**:
  - Se à vista: atualiza a transação de receita vinculada atomicamente.
  - Se fiado com amortizações já pagas: permite edição desde que o novo `total_amount >= paid_amount` (caso contrário, exige estorno/ajuste prévio das amortizações excedentes para preservar integridade contábil), recalculando `remaining_amount` e `status` automaticamente.
- Exclusão de venda ou de amortização estorna atomicamente as transações financeiras correspondentes.

### `BR-008` — Cartões de Crédito, Parcelamento e Pagamentos Parciais
- Parcelamentos dividem o valor em `N` parcelas vinculadas por `installment_group_id`, alocando eventual diferença de centavos na **1ª parcela**.
- A competência da fatura de uma compra é determinada no momento do lançamento segundo `closing_day`/`due_day` e persistida na fatura (`invoice_id`), de modo que alterar `due_day` no futuro **nunca** faz compras antigas sumirem.
- Pagamento integral de fatura quita apenas os itens ainda `pending`, sem sobrescrever `paid_at` ou `account_id` de itens já pagos anteriormente.
- Pagamento parcial de fatura ou item ocorre em transação atômica com vínculo estrutural (sem JSON em `notes`).
- Conta padrão sugerida ao quitar fatura sem informar conta é sempre uma conta `operational` (nunca `emergency_reserve` ou `goal_pocket`).

### `BR-009` — Caixinhas de Meta, Reserva de Emergência, CDI Automático e Rendimento Líquido
- Aplica-se tanto às **Caixinhas de Meta** (`goal_pocket`) quanto à **Caixinha de Reserva de Emergência** (`emergency_reserve`), cada uma mantendo identidade e papel próprios.
- O sistema mantém atualizada automaticamente a **taxa CDI anual oficial vigente** (com cache persistente como fallback em caso de indisponibilidade temporária da fonte).
- Cada caixinha define seu percentual do CDI (ex.: `100%`, `115%`, `120%`).
- **Projeção de rendimento:** considera a taxa equivalente do percentual do CDI configurado **já em base líquida estimada** (descontando IR padrão de renda fixa conforme prazo/regra regressiva padrão).
- **Meta optativa:** quando `target_amount` (e opcionalmente `target_date`) estiverem preenchidos — ou referência de meses de custo de vida na Reserva de Emergência —, o sistema calcula o progresso, a **média real de aportes mensais** e, havendo prazo definido, o **aporte mensal necessário** considerando juros compostos à taxa líquida projetada da caixinha.
- **Atualização do saldo efetivo:** ocorre **exclusivamente por lançamento manual** (aportes, resgates ou ação **"Lançar Rendimento"**). Ao lançar rendimento, o usuário pode informar:
  1. O **valor exato que rendeu** no período; **ou**
  2. O **saldo atual exibido no banco**, e o sistema calcula automaticamente `rendimento = saldo_informado − saldo_atual_no_app` e registra o lançamento de `yield`.

### `BR-010` — Orçamentos/Tetos e Distribuição de Entradas Recorrentes
- Orçamentos podem ser definidos para **entradas** e **saídas** por categoria ou escopo, em **valor fixo** ou **percentual**.
- Entradas recorrentes suportam regras de distribuição (`allocation_rules`) em valor fixo ou `%`, podendo apontar para caixinhas e/ou vincular a despesas recorrentes específicas. Ao confirmar o recebimento da entrada, o sistema gera uma sugestão pronta de transferências/reservas (execução confirmada pelo usuário, sem débito silencioso).

### `BR-011` — Propagação de Alterações em Recorrências
- Editar uma recorrência (`amount`, `due_day`, `category_id`, `description`, `account_id`, `pessimistic_day`) atualiza apenas lançamentos futuros ainda **pendentes** (`status = 'pending'`), **nunca** sobrescrevendo histórico já pago (`status = 'paid'`).

### `BR-012` — Idempotência e Proteção Contra Duplicidade
- Toda operação financeira de escrita (criar transação, quitar conta, transferir, registrar venda, amortizar fiado, lançar rendimento) deve ser protegida contra submissões duplicadas (chave de idempotência / bloqueio de reenvio enquanto em processamento), garantindo que cliques repetidos nunca gerem registros idênticos.

### `BR-013` — Fórmulas Canônicas de KPIs dos Painéis (Caixa, Patrimônio, Cartões e Comercial)
- **Taxa de Economia do Mês (%):** `(Entradas Consolidadas − Despesas Consolidadas) / Entradas Consolidadas × 100` (exibida como indisponível/neutra quando `Entradas Consolidadas = 0`).
- **Patrimônio Total Consolidado:** `Σ(Contas Operacionais) + Σ(Caixinhas de Contas) + Σ(Caixinhas de Meta) + Σ(Reserva de Emergência)`, sempre apresentável também decomposto por papel de conta e em série histórica mensal.
- **Cobertura da Reserva de Emergência (meses):** `Saldo da Caixinha de Reserva de Emergência / Custo Médio Mensal de Despesas Consolidadas` (média dos meses recentes consolidados com despesas > 0, ou referência configurada pelo usuário).
- **Ordenação da Wallet de Cartões:** cartões ativos ordenados de forma crescente pela data de vencimento da próxima fatura em aberto/fechada ainda não quitada (exibindo fechamento, vencimento, valor da fatura e limite disponível).
- **Comparativo Comercial (% vs. período anterior):** `((Valor_Atual − Valor_Anterior) / Valor_Anterior) × 100` para faturamento e quantidade de vendas/atendimentos (sinalizando ausência de base quando `Valor_Anterior = 0`).

