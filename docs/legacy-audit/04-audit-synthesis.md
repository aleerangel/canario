---
doc_id: AUD-004
title: Síntese Executiva do Diagnóstico do Legado e Matriz de Triagem
status: approved
normative: false
owner_scope: legacy-audit
depends_on:
  - GOV-002
  - AUD-001
  - AUD-002
  - AUD-003
last_updated: 2026-12-23
---

# Síntese Executiva do Diagnóstico do Legado e Matriz de Triagem (`AUD-004`)

> **Aviso Não-Normativo (`GOV-AUD-001`):** Este documento consolida exclusivamente os achados factuais de [`AUD-001`](./01-product-and-domain.md), [`AUD-002`](./02-ux-and-interface.md) e [`AUD-003`](./03-architecture-and-database.md), sem inspeção direta do código legado bruto e sem definir requisitos, design ou arquitetura do Canário 1.0. Seu papel é evidenciar correlações transversais e estruturar a triagem para o decisor humano.

---

## 1. Resumo Consolidado da Onda 1

A auditoria somente-leitura do sistema legado (`/home/alexandrerangel/Projetos/financeiro-app`) catalogou **101 achados rastreáveis**:

| Relatório | Escopo | Quantidade de Achados | Principais Sintomas Comprovados |
| :--- | :--- | :---: | :--- |
| [`AUD-001`](./01-product-and-domain.md) | Produto e Domínio | 49 (`AUD-DOM-001`–`049`) | 14 módulos em produto híbrido single-user; 8 contradições contábeis/domínio críticas; fluxos incompletos (cron, recorrências, estornos). |
| [`AUD-002`](./02-ux-and-interface.md) | UX e Interface | 27 (`AUD-UX-001`–`027`) | Navegação bifurcada sem URL no mobile; pares de modais divergentes; 99% fora dos tokens CSS; 0% de acessibilidade em modais/formulários; bug destrutivo em parcelamentos. |
| [`AUD-003`](./03-architecture-and-database.md) | Arquitetura, Banco e Desempenho | 25 (`AUD-TEC-001`–`011`, `AUD-DB-001`–`014`) | >30 queries por `/dashboard` com leitura 3x–5x duplicada; histórico integral em memória; escritas em leituras (N+1); RLS/índices custosos; falta de atomicidade e testes de integração. |

---

## 2. Correlações Transversais (Causa-Raiz Cruzada)

### `AUD-SYN-001` — Lentidão de Banco ↔ Travamento Percebido de UX
* **Achados correlacionados:** `AUD-DB-007`, `AUD-DB-008`, `AUD-DB-009`, `AUD-DB-010`, `AUD-DB-011`, `AUD-DB-012`, `AUD-DB-014`, `AUD-TEC-006`, `AUD-TEC-009` ↔ `AUD-UX-019`, `AUD-UX-020`.
* **Síntese factual:** A lentidão percebida pelo usuário não tem causa única, mas resulta de um efeito cascata entre servidor, banco e interface:
  1. O SSR de `/dashboard` bloqueia toda a resposta aguardando 9 Server Actions (>30 queries SQL, re-lendo `transactions`, `sales`, `sale_amortizations`, `subscription_invoices` e `accounts` de 3 a 5 vezes, e executando o dashboard comercial inteiro mesmo no modo pessoal — `AUD-DB-007`).
  2. Em vez de agregações SQL ou da RPC já existente (`get_account_prior_balance`, nunca chamada — `AUD-DB-002`), o servidor baixa históricos completos via `fetchAllPages` e agrega tudo em memória Node.js (`AUD-DB-010`, `AUD-DB-014`), sobre consultas com RLS não otimizado (`sale_items` com `EXISTS` linha a linha e `auth.uid()` sem `InitPlan` — `AUD-DB-011`) e filtros não-SARGable sem índices adequados (`AUD-DB-012`, `AUD-DB-013`).
  3. Leituras disparam escritas e waterfalls: `getTransactions` aguarda `syncMonthlyRecurrences` (N+1 `UPDATE`s — `AUD-DB-008`), e `NotificationBell` dispara ~11 queries sequenciais a cada montagem (`AUD-DB-009`).
  4. Na camada de UX, a ausência total de `loading.tsx`/`error.tsx` (`AUD-UX-019`) faz a tela congelar durante todo esse tempo; quando o HTML finalmente chega no desktop, `DashboardView` usa `dynamic(..., { ssr: false })` sem skeleton e ainda re-dispara 7 Server Actions se a conta não tiver transações no mês (`AUD-UX-020`).

### `AUD-SYN-002` — Duplicação Arquitetural Desktop/Mobile ↔ Regressões e Divergência de Regras
* **Achados correlacionados:** `AUD-TEC-003`, `AUD-TEC-004` ↔ `AUD-UX-001`, `AUD-UX-006`, `AUD-UX-008`, `AUD-UX-009`, `AUD-UX-026`.
* **Síntese factual:** O legado construiu árvores de componentes e fluxos separados para Desktop e Mobile (somando milhares de linhas em arquivos monolíticos de 800–1.501 linhas). Como consequência direta:
  * As duas tarefas mais frequentes do produto possuem **dois formulários incompatíveis** entre si (`TransactionModal` vs. `MobileQuickTransactionModal` em `AUD-UX-008`; `NewSaleModal` vs. `MobileNewSaleDrawer` em `AUD-UX-009`), com divergências reais de campos obrigatórios, categorias aceitas, meios de pagamento e edição de preço/data.
  * O alternador de contexto (`Negócio` vs. `Geral`/`Pessoal`) usa estados desconectados entre desktop e mobile (`AUD-UX-006`), e no mobile a navegação baseada em estado local em `/dashboard` oculta `/vendas` do menu principal e quebra o botão "Voltar" em `/vendas` e `/fiados` (`AUD-UX-001`, `AUD-UX-002`, `AUD-UX-003`).

### `AUD-SYN-003` — Modelagem por Tags Textuais e Falta de Atomicidade ↔ Contradições Contábeis e Risco de Perda de Dados
* **Achados correlacionados:** `AUD-DB-003`, `AUD-DB-006`, `AUD-DB-010`, `AUD-TEC-008` ↔ `AUD-DOM-027`, `AUD-DOM-028`, `AUD-DOM-029`, `AUD-DOM-030`, `AUD-DOM-032`, `AUD-DOM-037`, `AUD-DOM-040` ↔ `AUD-UX-018`.
* **Síntese factual:** Conceitos estruturais de domínio (transferências, ajustes de saldo, rendimentos, pagamentos parciais de cartão e escopo) são codificados como texto livre em `transactions.notes` (`AUD-DB-003`), o que gera efeitos colaterais destrutivos ao editar `scope`/`notes` (`AUD-DOM-037`) e faz cada tela interpretar os números de forma diferente:
  * **Receita do negócio** tem 3 fórmulas conflitantes entre Dashboard do Negócio, Dashboard Geral e Retrospectiva Mensal (`AUD-DOM-027`).
  * **Caixinhas (`pocket_bills`)** somem do Dashboard Geral mas aparecem no Dashboard do Negócio (`AUD-DOM-028`), e **transferências/ajustes** inflam a Retrospectiva Mensal (`AUD-DOM-029`).
  * **Fuso horário** diverge entre queries (`AUD-DOM-032`), e operações multi-etapa (pagamento parcial de fatura, baixa de mensalidade, estorno de venda, transferências) não são atômicas (`AUD-DOM-040`, `AUD-TEC-008`). Além disso, `updateAccountBalance` está sujeito ao corte silencioso de 1.000 linhas do PostgREST (`AUD-DB-010`).
  * No lado de UX, o `ConfirmDialog` binário impede cancelar a exclusão de compras parceladas (`AUD-UX-018`).

### `AUD-SYN-004` — Pivô Multi-Segmento Inacabado ↔ Vazamentos de "Barbearia" em Dados, Regras e UI
* **Achados correlacionados:** `AUD-TEC-007`, `AUD-TEC-009` ↔ `AUD-DOM-001`, `AUD-DOM-010`, `AUD-DOM-033` ↔ `AUD-UX-016`.
* **Síntese factual:** A evolução de "app de barbearia" para plataforma multi-segmento (7 segmentos + modo pessoal) deixou camadas superpostas: `getCategories()` recria `"Insumos & Barbearia"` em toda leitura mesmo quando `has_business = false` (`AUD-DOM-033`, `AUD-TEC-009`), regras de escopo e Retrospectiva Mensal ainda buscam substrings de barbearia (`AUD-DOM-033`), Server Actions mantêm dezenas de fallbacks defensivos para colunas antigas (`AUD-TEC-007`), e textos/placeholders/metadados da UI ainda exibem "barbearia" e "Finanças App" (`AUD-UX-016`).

### `AUD-SYN-005` — Ausência de Fundação de Design System e Acessibilidade ↔ Migração Visual Fragmentada
* **Achados correlacionados:** `AUD-UX-012`, `AUD-UX-013`, `AUD-UX-014`, `AUD-UX-015`, `AUD-UX-017`, `AUD-UX-022`, `AUD-UX-023`, `AUD-UX-024`, `AUD-UX-025`, `AUD-UX-027`.
* **Síntese factual:** Sem biblioteca de primitivos acessíveis e sem componentes base reutilizáveis, 40 modais/drawers foram construídos artesanalmente (`AUD-UX-015`). Os tokens `canary-*` de `globals.css` são usados por apenas 1 arquivo, enquanto 61 arquivos repetem hexadecimais hardcoded e 46 ainda carregam a paleta legada `zinc`/`emerald` (19 misturando ambas no mesmo arquivo — `AUD-UX-013`, `AUD-UX-014`). O resultado combina alta dívida visual com 0% de acessibilidade básica (0/40 modais com `role="dialog"`/`aria-modal`, 0/30 arquivos de formulário com `htmlFor`, 0 ocorrências de `focus-visible` e baixo contraste em textos de `9px–11px`).

### `AUD-SYN-006` — Fluxos Silenciosamente Quebrados, *Schema Drift* e Cobertura de Testes Insuficiente
* **Achados correlacionados:** `AUD-TEC-010`, `AUD-TEC-011`, `AUD-DB-001`, `AUD-DB-004`, `AUD-DB-005` ↔ `AUD-DOM-009`, `AUD-DOM-014`, `AUD-DOM-015`, `AUD-DOM-017`, `AUD-DOM-041`, `AUD-DOM-043` ↔ `AUD-UX-004`, `AUD-UX-021`.
* **Síntese factual:** Diversas funcionalidades aparentam existir na interface, mas falham silenciosamente:
  * `/api/cron/notifications` é bloqueado pelo middleware, falha por RLS ao chamar `createClient()` sem sessão e mantém segredo de fallback hardcoded no código-fonte (`AUD-DOM-041`, `AUD-DOM-043`, `AUD-TEC-010`).
  * Botão de privacidade (`showValues`) muda visualmente no header, mas não oculta valores em quase nenhuma página secundária (`AUD-UX-021`).
  * `recurrences.reserved_account_id` existe nos tipos TypeScript mas não nas migrations (`AUD-DB-001`, `AUD-DOM-009`); `getClients` omite `birth_date` e `last_contacted_at` (`AUD-DOM-014`); `cancelSubscriptionInvoice` não estorna receita já paga (`AUD-DOM-015`); link de cliente para nova venda em `ClientsList.tsx` usa query param errado (`AUD-UX-004`).
  * A ausência de testes de integração, UI, RLS e E2E (com testes unitários excluídos do `tsconfig.json` — `AUD-TEC-011`) explica por que essas regressões passam despercebidas.

---

## 3. Mapa de Riscos Críticos Observados (Referência para Não Repetir no 1.0)

| Severidade | Risco Comprovado no Legado | Evidências Principais |
| :---: | :--- | :--- |
| **Crítico** | Divergência de números financeiros entre telas e corrupção de saldo por falta de atomicidade / limite de 1.000 linhas do PostgREST | `AUD-DOM-027`, `AUD-DOM-028`, `AUD-DOM-029`, `AUD-DB-010`, `AUD-TEC-008` |
| **Crítico** | Exclusão irreversível de parcela ao tentar fechar/cancelar diálogo de confirmação | `AUD-UX-018` |
| **Crítico** | Exposição de segredos de fallback hardcoded (cron/VAPID), `SECURITY DEFINER` sem `search_path` e bloqueio comercial apenas na UI | `AUD-DOM-003`, `AUD-DOM-043`, `AUD-DB-005`, `AUD-TEC-010` |
| **Alto** | Explosão de queries (>30/tela), histórico integral em memória e ausência de estados de carregamento/erro | `AUD-DB-007`, `AUD-DB-008`, `AUD-DB-014`, `AUD-UX-019`, `AUD-UX-020` |
| **Alto** | Duplicação de fluxos Desktop vs. Mobile com regras incompatíveis e 0% de acessibilidade em modais/formulários | `AUD-TEC-004`, `AUD-UX-008`, `AUD-UX-009`, `AUD-UX-023`, `AUD-UX-024` |

---

## 4. Matriz de Decisões de Triagem para o Decisor Humano

As questões abaixo precisam ser respondidas pelo decisor humano para destravar as especificações normativas dos **Blocos 2, 3 e 4** (nenhum agente deve assumir essas respostas):

### 4.1 Triagem de Produto e Escopo (Entrada para o Bloco 2 — Visão e Requisitos)
1. **Corte funcional do Canário 1.0:** Dos 14 módulos existentes no legado (`AUD-DOM-005` a `AUD-DOM-018`), quais entram no escopo obrigatório do 1.0, quais serão simplificados e quais ficam explicitamente fora do 1.0 (ex.: *Clube de Assinaturas/Mensalidades*, *Retrospectiva Mensal*, *Radar de Retorno/VIP*, *Projeção de Rendimento CDI*, *Web Push/Notificações por E-mail*)?
2. **Modelo de conta e público-alvo:** O Canário 1.0 permanece estritamente **single-user** (`AUD-DOM-002`) com chaveamento Pessoal + Negócio multi-segmento (`AUD-DOM-001`), ou haverá necessidade de múltiplos usuários/colaboradores ou foco em um perfil específico?
3. **Autenticação e integrações externas:** O 1.0 manterá apenas Google OAuth + WhatsApp via deep-link + exportação local (`AUD-DOM-003`, `AUD-DOM-042`–`045`), ou exige login por e-mail/senha ou alguma integração externa adicional?

### 4.2 Triagem de Regras de Negócio Contraditórias (Entrada para o Bloco 2 — Regras de Domínio)
4. **Fórmula canônica de Receita do Negócio (`AUD-DOM-027`):** Receitas manuais marcadas com escopo `business` devem compor o faturamento do negócio em **todos** os painéis e relatórios? Vendas a prazo (fiado) devem contar estritamente pelo regime de caixa (valor recebido via entrada/amortização) em todas as telas?
5. **Semântica contábil das Caixinhas (`AUD-DOM-028`, `AUD-DOM-046`):** Para despesas pagas via caixinha de contas (`pocket_bills`), a despesa deve entrar nos totais/gráficos do fluxo geral no momento da transferência para a caixinha ou no momento da quitação efetiva da conta?
6. **Estoque/CMV vs. Despesas Operacionais no Break-Even (`AUD-DOM-038`, `AUD-DOM-047`):** Como o 1.0 deve tratar a relação entre compra de insumos/estoque (despesa) e custo de peças/produtos vendidos (CMV) para evitar dupla contagem?
7. **Edição e estorno de vendas/faturas (`AUD-DOM-015`, `AUD-DOM-049`):** Vendas já criadas (ou amortizadas) devem permitir edição de itens/valores ou apenas cancelamento/estorno integral atômico? Faturas de assinatura já pagas devem exigir estorno explícito ao cancelar?

### 4.3 Triagem de UX, Identidade Visual e Design System (Entrada para o Bloco 3)
8. **Unificação de fluxos responsivos (`AUD-UX-001`, `AUD-UX-008`, `AUD-UX-009`, `AUD-UX-026`):** Confirma-se o princípio de **fluxo único responsivo** (mesma regra, mesma URL e mesma capacidade entre mobile e desktop, adaptando apenas a apresentação) em vez de telas/modais duplicados?
9. **Escopo do modo de privacidade (`AUD-UX-021`):** O botão de ocultar valores sensíveis deve ser global e obrigatório em todas as telas com valores monetários do 1.0, ou restrito ao Dashboard?
10. **Prioridade de dispositivos e metas de fluidez (`AUD-UX-012`, `AUD-UX-026`):** Qual é o dispositivo primário do dia a dia (mobile-first em campo, desktop em balcão/escritório, ou paridade total incluindo tablet)?

### 4.4 Triagem Técnica e de Desempenho (Entrada para o Bloco 4 — Arquitetura e Dados)
11. **Metas mensuráveis de desempenho (NFRs):** Quais tempos-alvo de carregamento e resposta de interação o decisor define como aceitáveis para telas críticas (ex.: Dashboard, Extrato, Nova Venda/Transação) mesmo com histórico de vários anos de lançamentos?
12. **Política de migração de dados:** O Canário 1.0 nascerá com banco de dados limpo (*greenfield*) ou exigirá script de migração dos dados existentes do legado (`financeiro-app`)?
