---
doc_id: PRD-001
title: Visão de Produto, Escopo e Narrativas de Uso — Canário 1.0
status: draft
normative: true
owner_scope: product
depends_on:
  - GOV-001
  - GOV-003
  - AUD-001
  - AUD-002
  - AUD-004
last_updated: 2026-12-23
---

# Visão de Produto, Escopo e Narrativas de Uso (`PRD-001`)

> **Estado do documento:** Rascunho incremental (`draft`) consolidando os Movimentos 1 e 2 de [`GOV-003`](../governance/requirements-engineering-protocol.md). Será promovido a `approved` após validação integral de `PRD-001` a `PRD-004`.

---

## 1. Visão e Posicionamento do Produto

O **Canário 1.0** é um aplicativo **Web + PWA** (com suporte prioritário a **iPhone/iOS** via Tela de Início e Desktop), estritamente **single-user** autenticado por **Google OAuth**, projetado primariamente como um sistema excelente de **Finanças Pessoais**, acompanhado de uma **camada comercial enxuta e integrada**.

### Pilares de Valor (Derivados das Dores Reais e Premissas `GOV-REQ-001`)

1. **Clareza cognitiva e prazer de uso acima de volume de funções:** Interface limpa (inspirada na legibilidade de referências modernas como Monarch e Copilot), sem rigidez burocrática (evitando o peso operacional de ferramentas como YNAB) e sem o inchaço de um ERP multi-segmento.
2. **Um único caminho óbvio por tarefa:** Eliminação de fluxos duplicados ou divergentes entre mobile e desktop, com poucos cliques para operações frequentes.
3. **Confiança operacional e fluidez:** Feedback imediato de processamento em toda ação financeira e proteção estrita contra duplicidade (ex.: cliques repetidos nunca podem gerar transações idênticas).
4. **Visão realista de caixa ("Livre para Gastar" + Caixinhas de verdade):** Separação confiável entre dinheiro livre, dinheiro carimbado para contas futuras (com reserva parcial ou total sem marcar como pago) e patrimônio em metas/reserva com projeção automática de rendimento em % do CDI.
5. **Migração sem contaminação de design:** Os dados reais do legado (`financeiro-app`) serão migrados e transformados para se adequar ao modelo limpo do Canário 1.0 — nunca o contrário.

---

## 2. Narrativas-Chave de Uso (*Storytelling* de Referência para UX)

Estas narrativas descrevem a intenção e o resultado observável esperado, servindo de insumo direto para o **Bloco 3 (UX e Design System)** sem prescrever layout visual:

### Narrativa 1 — Recebimento e Separação Inteligente (Caixinha de Contas)
No dia 10 cai o salário (entrada recorrente). O usuário já tem configuradas regras de distribuição (em valor fixo ou percentual) vinculando fatias desse salário à *Reserva de Emergência*, à *Caixinha do Casamento* e à *Caixinha de Contas* (incluindo despesas recorrentes específicas). Ao confirmar o recebimento, o Canário sugere as transferências/separações. Na *Caixinha de Contas*, o usuário vincula o dinheiro separado aos lançamentos futuros: a fatura do cartão do dia 21 fica **Reservada (100%)** e o financiamento do dia 1 do mês seguinte fica **Parcialmente reservado** — sem marcar nenhum deles como pago. Quando o vencimento chega, o pagamento debita a caixinha e consolida a despesa normalmente.

### Narrativa 2 — "Quanto Posso Gastar Agora sem Quebrar o Próximo Mês?"
No meio do mês, há saldo na conta corrente, mas o financiamento do dia 1 do mês seguinte e a fatura do dia 21 ainda estão abertos. Ao abrir o painel, o usuário vê imediatamente:
- Em destaque, o **consolidado do mês** (Entradas, Despesas e Balanço realizados) e, logo abaixo, o **total previsto** (incluindo lançamentos futuros/pendentes), além do detalhamento de **entradas e despesas por categoria**;
- O indicador **Livre para Gastar**, que desconsidera dinheiro guardado em caixinhas de meta/reserva e já considera os compromissos futuros ainda não reservados (inclusive virada de mês, como o financiamento do dia 1).

### Narrativa 3 — Caixinha do Casamento a 120% do CDI
O usuário acompanha sua caixinha do casamento (120% do CDI) e outra caixinha a 115% do CDI. Sem precisar digitar manualmente a taxa CDI do mercado, o aplicativo usa a taxa CDI oficial atualizada para projetar quanto o saldo atual vai render, exibe a **média mensal de aportes reais** e calcula **quanto precisa guardar por mês** para atingir a meta definida até a data-alvo, já embutindo o rendimento composto esperado.

### Narrativa 4 — Comercial Enxuto, Fiados e Raio-X de Receitas
Ao prestar um serviço ou vender um produto (à vista ou fiado), o usuário registra o atendimento escolhendo cliente e item do catálogo sem enfrentar formulários de ERP. Se for fiado, acompanha o saldo em aberto e registra pagamentos parciais/totais. Em uma visão comercial dedicada e limpa, visualiza: participação e evolução do comercial nas suas entradas totais, **ticket médio**, **produtos/serviços mais vendidos**, **faturamento por cliente**, **top clientes** e **histórico por cliente**.

### Narrativa 5 — Lembretes no Tempo Certo e Fechamento do Mês
Mesmo com o PWA fechado no iPhone (instalado na Tela de Início), o usuário recebe notificações push configuráveis alertando sobre despesas futuras/vencimentos próximos, além da central de notificações no topo do aplicativo. Ao fim do mês, consulta a **Retrospectiva Mensal**, cujos números batem exatamente com os painéis financeiros.

---

## 3. Fronteira de Escopo (`1.0-core` vs. `horizon-1.1+` vs. `discarded`)

| Capacidade / Ideia | Classificação | Observações |
| :--- | :---: | :--- |
| Núcleo de Finanças Pessoais (Dashboard, Contas, Cartões/Faturas, Extrato + Exportação, Recorrências, Categorias) | `1.0-core` | Fluxo único responsivo, sem duplicações Desktop/Mobile. |
| Destaque Consolidado + Previsto (Entradas, Despesas, Balanço), visão por Categorias, Evolução Mensal (6/12m), Radar de Vencimentos, Taxa de Economia e Wallet de Cartões | `1.0-core` | Mantido e unificado sob regra contábil única; formato *wallet* detalhado no Bloco 3. |
| Painel de Patrimônio e Caixinhas (Patrimônio total/evolução, cobertura da Reserva de Emergência em meses e KPIs por caixinha) | `1.0-core` | Separação clara entre dinheiro livre, contas reservadas, metas e reserva. |
| Indicador "Livre para Gastar" (horizonte além do mês atual, excluindo metas/reserva) | `1.0-core` | Fórmula exata fechada em `PRD-002`. |
| Caixinhas de Contas com reserva parcial/total vinculada a lançamentos futuros e faturas (sem marcar como pago) | `1.0-core` | Redesenho completo frente ao legado. |
| Caixinhas de Meta/Reserva com % do CDI automático, projeção de rendimento, média de aportes e meta por valor + prazo | `1.0-core` | App consulta taxa CDI vigente (com fallback seguro). |
| Orçamento / Teto (entradas e saídas, em valor ou %) + Regras de distribuição sugerida para entradas recorrentes | `1.0-core` | Permite vincular destino a despesas recorrentes e caixinhas. |
| Comercial Enxuto (Catálogo de produtos/serviços, Clientes com histórico, Vendas/Atendimentos, Fiados/Contas a Receber, Raio-X Comercial) | `1.0-core` | Ticket médio, participação/evolução comercial, top itens e top clientes. |
| Retrospectiva Mensal (*Monthly Wrapped*) | `1.0-core` | Recalculada com a mesma fonte de verdade dos painéis. |
| Notificações In-App + Web Push (PWA/iOS) com lembretes personalizáveis | `1.0-core` | Foco especial em alertas de despesas futuras e vencimentos. |
| Atalho central de ações rápidas (poucos cliques) | `1.0-core` (intenção) | Detalhe visual/interativo definido no Bloco 3 (UX/UI). |
| Suporte a uso offline em PWA (leitura em cache + sincronização segura quando viável) | `1.0-core` (sujeito a desenho técnico no Bloco 4) | Detalhamento arquitetural e limites de iOS Safari definidos no Bloco 4. |
| Integração bancária automática (Open Finance) / Emissão fiscal | `horizon-1.1+` | Fora do 1.0; arquitetura não cria bloqueios futuros. |
| Modo de privacidade (botão para ocultar valores monetários) | `discarded` | Removido no 1.0 por decisão do decisor. |
| Clube de Assinaturas & Mensalidades | `discarded` | Removido no 1.0. |
| Controle de Estoque e Composição de Peças por Serviço | `discarded` | Removido no 1.0. |
| Radar de Retorno Preditivo e Selo VIP automático | `discarded` | Substituído por histórico e faturamento por cliente. |
| Links/Templates de WhatsApp e configuração de Chave Pix de cobrança | `discarded` | Removido no 1.0. |
| Motor de 7 segmentos de negócio e presets de barbearia | `discarded` | Removido no 1.0. |
| Pré-preenchimento automático de última conta/categoria ("lançamento inteligente") | `discarded` | Descartado pelo decisor. |

---

## 4. Matriz de Destino dos 14 Módulos do Legado (`AUD-001`)

| ID Legado | Módulo no Legado | Destino no Canário 1.0 | Resumo da Transformação |
| :--- | :--- | :---: | :--- |
| `AUD-DOM-005` | Dashboards (Geral e Negócio) | **Redesenhar (`1.0-core`)** | Unificar sob fórmula única; consolidado + previsto, categorias, "Livre para Gastar" e visão comercial enxuta. |
| `AUD-DOM-006` | Contas, Caixinhas, Reserva e Rendimentos | **Evoluir (`1.0-core`)** | Reserva parcial/total para contas futuras; CDI automático por caixinha (ex.: 115%, 120%), média de aportes e meta com prazo. |
| `AUD-DOM-007` | Cartões de Crédito e Faturas | **Manter e corrigir (`1.0-core`)** | Corrigir ciclo, pagamentos parciais atômicos e permitir reservar valor de fatura na caixinha. |
| `AUD-DOM-008` | Extrato de Transações + Exportação | **Manter e unificar (`1.0-core`)** | Fluxo único de criação/edição, filtros consistentes, proteção contra duplo clique e exportação PDF/XLSX/CSV. |
| `AUD-DOM-009` | Recorrências (Contas Fixas) | **Evoluir (`1.0-core`)** | Regras de distribuição (valor/%) em entradas recorrentes vinculadas a despesas/caixinhas + sincronização limpa. |
| `AUD-DOM-010` | Categorias | **Manter e limpar (`1.0-core`)** | Remover recriação hardcoded de barbearia; suportar orçamentos/tetos por categoria. |
| `AUD-DOM-011` | Catálogo de Produtos/Serviços e Estoque | **Simplificar (`1.0-core`)** | Manter apenas cadastro simples de produtos e serviços (nome, tipo, preço padrão); remover estoque e peças. |
| `AUD-DOM-012` | Atendimentos & Vendas (Comandas) | **Simplificar (`1.0-core`)** | Lançamento rápido vinculado a cliente e itens, à vista ou fiado; remover fluxo monolítico e WhatsApp. |
| `AUD-DOM-013` | Central de Fiados (Contas a Receber) | **Simplificar (`1.0-core`)** | Saldo em aberto por cliente e amortizações atômicas; remover cobrança WhatsApp/Pix. |
| `AUD-DOM-014` | CRM de Clientes e Radar de Retorno | **Simplificar (`1.0-core`)** | Cadastro de clientes, histórico completo, faturamento por cliente e ranking; remover Radar preditivo e selo VIP. |
| `AUD-DOM-015` | Clube de Assinaturas & Mensalidades | **Remover (`discarded`)** | Retirado do 1.0; dados históricos tratados em `PRD-004`. |
| `AUD-DOM-016` | Retrospectiva Mensal (*Monthly Wrapped*) | **Manter e corrigir (`1.0-core`)** | Alinhar 100% à fórmula canônica de receitas, despesas e comercial (sem transferências/ajustes). |
| `AUD-DOM-017` | Central de Notificações e Cron | **Reconstruir (`1.0-core`)** | Notificações in-app + Web Push funcional em PWA/iOS com lembretes personalizáveis. |
| `AUD-DOM-018` | Configurações do Negócio e Mensagens | **Simplificar (`1.0-core`)** | Apenas preferências pessoais/notificações e toggle/nome comercial básico; remover 7 segmentos, Pix e templates WhatsApp. |
