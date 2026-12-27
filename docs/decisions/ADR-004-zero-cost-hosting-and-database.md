---
doc_id: ADR-004
title: Hospedagem e Banco de Dados em Orçamento Estrito Custo Zero (Cloudflare Workers + Neon Postgres São Paulo)
status: approved
normative: true
owner_scope: architecture
depends_on:
  - GOV-005
  - ADR-003
  - PRD-004
superseded_by: null
last_updated: 2026-12-27
---

# `ADR-004` — Hospedagem e Banco de Dados em Orçamento Estrito Custo Zero

## 1. Contexto e Problema

O protocolo [`GOV-005`](../governance/architecture-and-data-protocol.md) (`GOV-ARC-001`) fixa orçamento estrito de **R\$ 0 / US\$ 0 por mês** usando exclusivamente *free tiers* sustentáveis (sem créditos temporários), preservando latência baixa no Brasil (`NFR-PERF-001`), transações ACID reais (`NFR-REL-001`), agendamento confiável (`NFR-PLAT-003`, `NFR-REL-002`) e aderência a Termos de Serviço considerando que o aplicativo possui camada Comercial single-user.

## 2. Alternativas Consideradas

1. **Cloudflare Workers (Static Assets + API Hono + Cron Triggers) + Neon Postgres Free em `aws-sa-east-1` (São Paulo):**
   - *Limites reais:* Workers Free oferece **100.000 requisições/dia**, banda ilimitada em assets estáticos, zero *cold start*, Cron Triggers nativos e **sem proibição de uso comercial nos ToS**; Neon Free oferece **1 GB de storage**, **100 CU-hours/mês**, **5 GB egress**, **região São Paulo (`aws-sa-east-1`)** disponível no plano gratuito e **sem pausa de 7 dias** (apenas *scale-to-zero* após 5 min ocioso com retomada automática em ~300–500 ms).
   - *Trade-off:* Limite de **10 ms de CPU por invocação** no Workers Free (tempo de espera de I/O/SQL não conta).
2. **Cloudflare Workers + Cloudflare D1 (SQLite):**
   - *Limites reais:* 500 MB/banco, 5M leituras de linhas/dia, 100k escritas/dia, zero pausa e provedor único.
   - *Trade-off:* *Hard-fail* imediato ao exceder cota diária; sem garantia de região América do Sul no free tier (~120 ms extras de rede); menor riqueza transacional/constraints frente ao PostgreSQL.
3. **Vercel Hobby + Neon Postgres (`aws-sa-east-1`):**
   - *Limites reais:* 1M invocações/mês e runtime Node.js completo (timeout até 300 s).
   - *Trade-off:* **ToS da Vercel Hobby proíbem uso comercial** e cron nativo é limitado a 1x/dia com janela de ±59 min.
4. **Supabase Free (descartado):** Pausa completamente o projeto após **7 dias de inatividade**, exigindo reativação manual no painel — risco operacional inaceitável para finanças pessoais.

## 3. Decisão

Adotar a **Alternativa 1**:
1. **Compute e Assets Estáticos:** **Cloudflare Workers** servindo o bundle PWA (*Static Assets* na borda global) + API **Hono** + **Cron Triggers** em um único deploy.
2. **Banco de Dados Relacional:** **Neon Postgres (Free Tier)** provisionado obrigatoriamente na região **AWS São Paulo (`aws-sa-east-1`)**, conectado a partir do Worker via driver `@neondatabase/serverless` (HTTP/WebSocket compatível com V8 isolate).
3. **Gestão de Segredos:** 100% das credenciais (`DATABASE_URL`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`, chaves `VAPID_*`, `ALLOWED_USER_EMAIL`) armazenadas exclusivamente como *Secrets* do Cloudflare Workers (zero segredos no código-fonte — `NFR-REL-001`).

## 4. Consequências

* **Positivas:** Custo mensal real de **US\$ 0** sem violação de ToS comerciais; baixa latência Brasil–São Paulo; zero pausa semanal por inatividade; PostgreSQL ACID completo (transações atômicas, `CHECK`, índices parciais, CTEs, `BIGINT` para centavos); 1 GB de storage comporta décadas de registros single-user.
* **Trade-offs e cuidados:** Todo endpoint no Worker deve respeitar o orçamento de **10 ms de CPU** — delegando agregações pesadas ao SQL do Neon, usando Web Crypto nativa (`crypto.subtle`) para sessão/Web Push e gerando PDFs estritamente no cliente. Na primeira requisição após >5 min ocioso, o *scale-to-zero* do Neon pode adicionar ~300–500 ms uma única vez, absorvido visualmente pelo cache local do PWA (`ADR-005`).
