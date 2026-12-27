---
doc_id: ARC-001
title: Arquitetura de Software, Módulos e Fronteiras — Canário 1.0
status: approved
normative: true
owner_scope: architecture
depends_on:
  - GOV-005
  - ADR-003
  - ADR-004
  - ADR-005
  - ADR-006
  - PRD-002
  - PRD-003
  - PRD-004
  - UX-001
  - UX-002
  - DS-001
  - DS-002
last_updated: 2026-12-27
---

# Arquitetura de Software, Módulos e Fronteiras (`ARC-001`)

Este documento especifica a topologia de software, a decomposição modular (`MOD-001`–`009`), as fronteiras entre UI, domínio e infraestrutura, e os pipelines de leitura rápida, offline PWA e jobs assíncronos do Canário 1.0.

---

## 1. Visão Macro e Topologia de Deploy (`ARC-TOP-001`)

O Canário 1.0 é um **monólito modular limpo em deploy único** no **Cloudflare Workers** (`@cloudflare/vite-plugin`), conectado ao **Neon Postgres** na região **AWS São Paulo (`aws-sa-east-1`)** (`ADR-003`, `ADR-004`):

```mermaid
flowchart LR
    PWA["PWA React 19 + TanStack<br/>(iOS Safari / Desktop)"]
    SW["Service Worker + IndexedDB<br/>(Cache + Outbox Queue)"]
    CF["Cloudflare Worker<br/>(Static Assets + Hono API + Cron)"]
    DB[("Neon Postgres<br/>aws-sa-east-1")]
    PUSH["APNs Web / FCM / Mozilla<br/>(Web Push VAPID)"]
    BCB["API SGS Banco Central<br/>(Taxa CDI)"]

    PWA <--> SW
    PWA <-->|"HTTPS / Hono RPC + Cookie HttpOnly"| CF
    CF <-->|"@neondatabase/serverless (SQL + ACID)"| DB
    CF -->|"Cron 08:00 BRT (Web Crypto)"| PUSH
    CF -->|"Cron 09:30 BRT seg-sex"| BCB
```

### Estrutura de Camadas e Regra Estrita de Dependência (`ARC-LAY-001`)

```text
src/
├── domain/        # Regras puras (zero I/O, zero React, zero SQL): centavos, America/Sao_Paulo,
│                  # Livre para Gastar (BR-005), CDI/IR (BR-009), parcelamento, Zod schemas e erros
├── server/        # API Hono + Drizzle ORM + Serviços Transacionais + Cron Triggers (scheduled)
└── web/           # PWA React 19 + TanStack Router/Query + Design System (DS-001/002) + Motor Offline
```

1. **`src/domain` → zero dependências externas de I/O/UI:** contém todas as fórmulas contábeis canônicas (`BR-001`–`013`), contratos Zod e códigos de erro. Pode ser executado tanto no Worker quanto no PWA (para pré-cálculo/validação instantânea offline).
2. **`src/server` → importa apenas `src/domain`:** aplica autenticação, isolamento do titular (`user_id`), transações ACID no Postgres e integração com serviços externos (Google OAuth, Web Push, BCB SGS).
3. **`src/web` → importa apenas `src/domain` e tipos de cliente Hono RPC:** nunca importa código de `src/server`; consome exclusivamente os tokens e primitivos de `DS-001`/`DS-002` em fluxo único responsivo (`UX-IA-001`).

---

## 2. Decomposição Modular (`MOD-001` a `MOD-009`)

| ID | Módulo | Responsabilidade Canônica | Cobertura |
| :--- | :--- | :--- | :--- |
| **`MOD-001`** | **Identidade, Sessão e Configurações** | Fluxo Google OAuth 2.0 single-user com *allowlist* (`ALLOWED_USER_EMAIL`), sessão `HttpOnly`, provisionamento mínimo limpo e preferências (incluindo toggle do modo comercial). | `REQ-001`, `REQ-002` |
| **`MOD-002`** | **Livro-Razão e Extrato** | CRUD atômico de lançamentos tipados (`income`, `expense`, `refund`, `transfer`, `balance_adjustment`, `yield`), transferências pareadas (`transfer_group_id`), confirmação rápida do dia e ações em lote idempotentes. | `REQ-009`, `REQ-016`, `BR-002`, `BR-003`, `BR-012` |
| **`MOD-003`** | **Contas, Caixinhas, Reservas e Patrimônio** | Contas por papel (`operational`, `bills_pocket`, `goal_pocket`, `emergency_reserve`), fluxo *"Bater Saldo"*, gestão reversível de `ExpenseReservation`, lançamento de rendimentos e indicadores de Patrimônio/CDI. | `REQ-005`, `REQ-006`, `REQ-007`, `REQ-015`, `BR-004`, `BR-009` |
| **`MOD-004`** | **Cartões de Crédito e Faturas** | Cadastro de cartões, ciclos explícitos de fatura (`YYYY-MM`), parcelamento com diferença de centavos na 1ª parcela, estornos no cartão, pagamento integral/itens/parcial genérico (`InvoicePayment`) e ordenação da *Wallet*. | `REQ-008`, `BR-008`, `BR-013` |
| **`MOD-005`** | **Planejamento, Recorrências e Orçamentos** | Categorias (`personal`/`business`; `income`/`expense`/`both`), tetos de despesa e metas de dinheiro guardado (R\$ ou `%` da Receita Prevista), materialização de recorrências (horizonte ≥ 60 dias) e sugestões de distribuição (`allocation_rules`). | `REQ-010`, `REQ-011`, `BR-010`, `BR-011` |
| **`MOD-006`** | **Motor Analítico, Painel e *Wrapped*** | **Fonte única de verdade** de leitura para Painel (Consolidado vs. Previsto, **Entradas e Despesas por Categoria**, Taxa de Economia, Evolução 6/12m, Radar, *Livre para Gastar* 60 dias) e Retrospectiva *Wrapped*. | `REQ-003`, `REQ-004`, `REQ-013`, `BR-005`, `BR-013` |
| **`MOD-007`** | **Comercial Enxuto e Fiados** | Catálogo simples (`product`/`service`), clientes, vendas à vista ou fiado editáveis atomicamente, amortizações/estornos e Raio-X Comercial estritamente sob regime de caixa. | `REQ-012`, `REQ-013`, `BR-006`, `BR-007` |
| **`MOD-008`** | **Notificações, Web Push e Cron** | Central in-app, `push_subscriptions` por dispositivo, envio Web Push via Web Crypto (`crypto.subtle`) e handlers `scheduled()` para alertas diários deduplicados, materialização de recorrências e taxa CDI. | `REQ-014`, `NFR-PLAT-003`, `NFR-REL-002`, `ADR-006` |
| **`MOD-009`** | **Motor Offline e Sincronização PWA** | Service Worker (*App Shell*), cache IndexedDB do TanStack Query, *Outbox Queue* FIFO com `client_mutation_id`, *Foreground Sync* e máquina de resolução de conflitos `409`. | `NFR-PLAT-002`, `ADR-005` |

---

## 3. Invariantes de Desempenho e Leitura Rápida (`ARC-PERF-001`)

Para sustentar **navegação `p95 ≤ 500 ms`**, **mutações `p95 ≤ 400 ms`** e **LCP `≤ 800 ms` (Desktop) / `≤ 1,5 s` (4G)** (`NFR-PERF-001`), eliminando estruturalmente `AUD-SYN-001`:

1. **Proibição estrita de escrita em leitura:** nenhuma rota `GET` executa `INSERT`, `UPDATE` ou `DELETE`. A materialização de lançamentos recorrentes (`BR-011`) ocorre exclusivamente:
   - Na criação, edição ou reativação da recorrência (`POST`/`PATCH` em `MOD-005`);
   - Na execução diária do Cron (`08:00 BRT`, `MOD-008`), mantendo sempre o horizonte mínimo de 60 dias.
2. **Endpoints consolidados por tela principal (Zero Waterfall):**
   - `/painel` consome **1 único endpoint** (`GET /api/v1/dashboard?month=YYYY-MM&scope=all|personal|business&evolutionMonths=6|12`) que retorna em 1–2 consultas SQL agregadas (CTEs no Neon Postgres) os blocos globais (Card do Dia, *Livre para Gastar*, *Wallet* de Cartões) e os blocos filtrados por escopo (Resumo Consolidado/Previsto, Entradas e Despesas por Categoria, Tetos/Metas, Evolução 6/12m e Radar);
   - `/carteira`, `/comercial` e `/retrospectiva` seguem o mesmo padrão de 1 endpoint agregado por visão; `/extrato` usa **paginação por cursor** (nunca carregando histórico integral em memória).
3. **Orçamento de CPU do Worker (`≤ 10 ms` por requisição):**
   - Agregações e somas de saldo rodam em SQL no Neon Postgres (`DB-001`), nunca trazendo milhares de linhas para o JavaScript;
   - Geração de **PDF do Extrato (`REQ-009`)** executa 100% no cliente;
   - *Code-splitting* por rota no Vite mantém o bundle inicial mínimo (gráficos, PDF e *Wrapped* carregam sob demanda).
4. **Camada Comercial Sob Demanda:** consultas de `MOD-007` nunca são disparadas quando o usuário navega em `/painel` ou quando `business_mode_enabled = false`.

---

## 4. Pipeline Offline e Reconciliação iOS PWA (`ARC-OFF-001`)

Implementando [`ADR-005`](../decisions/ADR-005-ios-pwa-offline-sync.md) dentro de `MOD-009`:

1. **Camada de Leitura:** Service Worker pré-cacheia o *App Shell*; TanStack Query persiste os snapshots recentes (`dashboard`, `extract`, `wallet`, `cards`, `commercial`, `planning`) em **IndexedDB** (`canario_query_cache`) com timestamp `last_synced_at`. Em falha de rede, a UI exibe os dados em cache + banner discreto offline (`UX-SCR-000`).
2. **Camada de Escrita (*Outbox Queue*):**
   - Ao acionar uma mutação permitida offline (`ADR-005`), o cliente gera `client_mutation_id` (UUID v4), grava o comando na store `outbox_mutations` (banco IndexedDB `canario_outbox`) com `expected_version` e atualiza o cache local otimisticamente em `≤ 50 ms` (`NFR-PERF-002`) com marcador *"Pendente de sync"*;
   - Controles de ações *online-only* exibem estado desabilitado/informativo claro enquanto `navigator.onLine === false`.
3. **Drenagem (*Foreground Sync*):**
   - Um coordenador único (`SyncEngine`) observa `online`, `visibilitychange` (`visible`), `focus` e o botão *"Sincronizar agora"*;
   - Processa a fila estritamente em **ordem FIFO** enviando o header `Idempotency-Key: <client_mutation_id>`.
   - `2xx` → remove da fila e invalida as queries afetadas;
   - Erro transitório (`5xx` / timeout / offline) → mantém na fila com *backoff* exponencial;
   - `409 Conflict` (divergência de `version` ou violação de invariante como `bills_pocket` sem saldo livre) → move item para estado `conflict`, pausa itens dependentes e abre diálogo explícito de resolução ao usuário (**Manter servidor** ou **Reaplicar alteração**).

---

## 5. Pipeline de Web Push e Jobs Assíncronos (`ARC-JOB-001`)

Implementando [`ADR-006`](../decisions/ADR-006-web-push-and-cron.md) dentro de `MOD-008`:

1. **Cron Diário (`08:00 BRT` / `11:00 UTC`):**
   - Executa em `scheduled()` diretamente no serviço interno do Worker (sem passar por middleware de sessão HTTP);
   - Passo 1: garante horizonte ≥ 60 dias das recorrências ativas (`MOD-005`, idempotente por `(recurrence_id, occurrence_date)`);
   - Passo 2: avalia os 4 tipos de alerta de `REQ-014` em `America/Sao_Paulo`, insere na tabela `notifications` com `ON CONFLICT (user_id, dedup_key) DO NOTHING` e dispara Web Push via `crypto.subtle` (VAPID `ES256` + RFC 8291) para cada inscrição ativa em `push_subscriptions`;
   - Passo 3: exclui automaticamente inscrições que retornarem HTTP `404` ou `410 Gone`;
   - Passo 4: remove registros expirados de `idempotency_keys` (> 30 dias) e `sessions` expiradas (`DB-001`).
2. **Cron CDI (`09:30 BRT` / `12:30 UTC`, seg–sex):**
   - Consulta a série oficial do CDI no Banco Central (SGS) com timeout curto (`5 s`);
   - Em sucesso, atualiza `economic_indicators` (`code = 'CDI_ANNUAL'`) no Neon; em falha, mantém o último valor válido em cache sem impactar nenhuma tela (`NFR-REL-002`).
