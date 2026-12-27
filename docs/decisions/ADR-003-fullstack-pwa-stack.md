---
doc_id: ADR-003
title: Stack de Aplicação Full-Stack Tipada e PWA-First
status: approved
normative: true
owner_scope: architecture
depends_on:
  - GOV-005
  - PRD-003
  - PRD-004
  - DS-001
  - UX-001
  - DS-002
superseded_by: null
last_updated: 2026-12-27
---

# `ADR-003` — Stack de Aplicação Full-Stack Tipada e PWA-First

## 1. Contexto e Problema

O Canário 1.0 é um produto **100% autenticado e single-user** (`REQ-001`), sem necessidade de SEO público, mas com exigências rígidas de fluidez (**navegação `p95 ≤ 500 ms`**, **LCP `≤ 800 ms` desktop / `≤ 1,5 s` mobile 4G**, feedback visual `≤ 50 ms` — `NFR-PERF-001/002`), **uso offline completo em PWA iOS/Desktop (`NFR-PLAT-002`)** e fidelidade rigorosa ao Design System *dark-first* e WCAG 2.1 AA (`DS-001`, `DS-002`). O sistema legado demonstrou que SSR bloqueante acoplado a Server Actions em cascata degradou a navegação e dificultou consistência entre mobile e desktop (`AUD-SYN-001`, `AUD-SYN-002`).

## 2. Alternativas Consideradas

1. **React 19 + TypeScript + Vite (SPA/PWA) + TanStack Router & Query + Tailwind CSS v4 + Radix UI + API Hono (TypeScript + Zod + Drizzle ORM):**
   - *Prós:* *App Shell* estático pré-cacheado no Service Worker (Workbox/Serwist), navegação client-side instantânea (~20–80 ms sobre cache local + revalidação), encaixe natural com fila offline em IndexedDB, contrato tipado ponta a ponta via Hono RPC + Zod, primitivos acessíveis maduros (Radix UI) e base limpa/legível para agentes no Bloco 5+.
   - *Contras:* Exportação PDF (`REQ-009`) deve rodar no cliente (sem renderização pesada de PDF no servidor); exige disciplina de *code-splitting* por rota para manter LCP baixo.
2. **Next.js (App Router) + Tailwind CSS v4 + Radix UI + Route Handlers:**
   - *Prós:* Ecossistema amplo e familiaridade com SSR/Node.js.
   - *Contras:* RSC streams e Server Actions não operam offline em PWA, forçando a duplicar camada client-side (TanStack Query + IndexedDB + Route Handlers) sem aproveitar SSR; além disso, o melhor deploy gratuito (Vercel Hobby) restringe uso comercial nos Termos de Serviço.

## 3. Decisão

Adotar a **Alternativa 1**:
1. **Front-end PWA:** **React 19 + TypeScript + Vite**, roteamento tipado em URL única com **TanStack Router** (`UX-IA-001`), cache/estado servidor com **TanStack Query** (persistido em IndexedDB), estilização com **Tailwind CSS v4** mapeado estritamente aos tokens CSS de `DS-001` e primitivos acessíveis WCAG 2.1 AA com **Radix UI** (`DS-002`).
2. **Back-end API:** **Hono** em TypeScript com validação de entrada/saída via **Zod** e tipagem ponta a ponta (**Hono RPC**), separando rotas HTTP, regras de domínio puras e repositórios de dados.
3. **Acesso a Dados:** **Drizzle ORM** sobre PostgreSQL (SQL explícito, migrações versionadas, suporte a transações ACID e consultas agregadas sem ORM pesado).
4. **Autenticação Single-User (`REQ-001`):** **Google OAuth 2.0** (via `arctic` ou Better Auth em modo enxuto) com sessão assinada em cookie `HttpOnly; Secure; SameSite=Lax`, validação obrigatória na camada de servidor e *allowlist* explícita do titular único via variável de ambiente (`ALLOWED_USER_EMAIL`).
5. **Exportação PDF (`REQ-009`):** Geração 100% no cliente respeitando exatamente os filtros ativos do Extrato, mantendo a API leve.

## 4. Consequências

* **Positivas:** Eliminação estrutural do bloqueio de SSR (`AUD-SYN-001`); 100% de compatibilidade nativa com PWA offline; fronteira clara entre UI, domínio puro e persistência; baixo custo cognitivo para manutenção solo e agentes da Onda 3.
* **Trade-offs e cuidados:** O bundle inicial da SPA deve usar *lazy loading* por rota (especialmente gráficos, exportação PDF e Retrospectiva *Wrapped*) para garantir LCP `≤ 800 ms` desktop e `≤ 1,5 s` mobile 4G (`NFR-PERF-001`).
