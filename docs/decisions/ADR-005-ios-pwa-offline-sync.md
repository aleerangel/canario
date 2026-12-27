---
doc_id: ADR-005
title: Arquitetura Real de Offline e Sincronização para iOS Safari PWA
status: approved
normative: true
owner_scope: architecture
depends_on:
  - GOV-005
  - ADR-003
  - PRD-002
  - PRD-004
  - UX-002
superseded_by: null
last_updated: 2026-12-27
---

# `ADR-005` — Arquitetura Real de Offline e Sincronização para iOS Safari PWA

## 1. Contexto e Problema

`NFR-PLAT-002` exige suporte completo a uso offline no `1.0-core` (leitura do último estado sincronizado + escrita em fila local persistente com sincronização segura, idempotente e com detecção explícita de conflitos), priorizando **iPhone (iOS Safari instalado na Tela de Início como PWA)**. Entretanto, o WebKit/iOS impõe duas restrições reais que invalidam desenhos ingênuos:
1. **Ausência de `Background Sync API` nativa:** o Service Worker não acorda sozinho com o app fechado para drenar filas pendentes;
2. **Política de armazenamento:** embora PWAs instalados na Tela de Início possuam contador próprio isolado da limpeza de 7 dias do Safari comum, o iOS ainda pode aplicar evicção LRU sob pressão extrema de disco ou abandono prolongado.

## 2. Alternativas Consideradas

1. **Local-Read Cache (IndexedDB) + Outbox Queue Idempotente + Foreground Sync + Lock Otimista (`version`) com recorte pragmático de operações:**
   - *Prós:* 100% compatível com iOS Safari PWA; feedback visual imediato (`≤ 50 ms`); zero corrupção silenciosa de saldos; complexidade controlada para sistema single-user.
   - *Contras:* A sincronização ocorre apenas quando o usuário reabre/foca o PWA com conexão (não em segundo plano fechado); operações administrativas raras exigem conexão.
2. **Engine Local-First com réplica SQLite/CRDT completa no cliente (ex.: ElectricSQL, PowerSync, Replicache):**
   - *Prós:* Operação offline indistinguível de local para qualquer operação.
   - *Contras:* *Over-engineering* severo para single-user, alto custo operacional/infraestrutura (viola simplicidade e/ou teto US\$ 0/mês) e risco alto de divergência em invariantes contábeis complexas (ex.: reservas em caixinhas e amortização de fiados).

## 3. Decisão

Adotar a **Alternativa 1**:
1. **Leitura Offline:**
   - *App Shell* estático gerenciado por Service Worker (Workbox/Serwist);
   - Snapshots de consultas do TanStack Query persistidos em **IndexedDB** (com tratamento defensivo de `QuotaExceededError`), exibindo indicador explícito de estado offline e horário da última sincronização (`UX-SCR-000`).
2. **Escrita Offline (*Outbox Queue* persistente em IndexedDB):**
   - Toda mutação offline gera um registro na store `outbox_mutations` (banco IndexedDB `canario_outbox`) contendo `client_mutation_id` (UUID v4 = chave de idempotência `BR-012`), `operation_type`, `payload`, `expected_version` (para edições/exclusões) e `created_at`;
   - A UI aplica atualização otimista segura com selo discreto de *"Pendente de sincronização"* (`≤ 50 ms`, `NFR-PERF-002`).
3. **Recorte Pragmático de Operações Offline:**
   - **Permitidas offline:** criar/editar/quitar lançamentos, confirmar pendência do dia, registrar/amortizar vendas e fiados, realizar transferências e reservar/desreservar em *Caixinha de Contas*;
   - **Online-only (com aviso claro offline):** alterações de configurações/OAuth, arquivamento/exclusão estrutural de contas/cartões, alteração de ciclo de cartão e ações destrutivas em massa — evitando conflitos estruturais irreconciliáveis.
4. **Sincronização em Primeiro Plano (*Foreground Sync*):**
   - Disparada automaticamente em `online`, `visibilitychange` (ao retornar ao PWA), `focus` e por ação explícita *"Sincronizar agora"*, drenando a fila em ordem FIFO com *backoff* exponencial.
5. **Detecção e Resolução Explícita de Conflitos:**
   - Criações novas são idempotentes no servidor via `(user_id, idempotency_key)`;
   - Edições/exclusões validam `version` (lock otimista). Em caso de divergência (`409 Conflict`), o item é pausado sem corromper o servidor e o usuário escolhe explicitamente **"Manter versão do servidor"** ou **"Aplicar minha alteração"**.

## 4. Consequências

* **Positivas:** Atende integralmente `NFR-PLAT-002` dentro das limitações reais do iOS Safari sem dependências pagas; protege `BR-004`, `BR-007` e `BR-012` no servidor (fonte única de verdade contábil).
* **Trade-offs e cuidados:** O PWA deve orientar claramente a instalação na Tela de Início do iOS (que mitiga a evicção de 7 dias e habilita Web Push) e exibir contador visível caso haja itens pendentes na fila aguardando reconexão.
