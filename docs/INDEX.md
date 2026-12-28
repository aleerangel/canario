---
doc_id: IDX-001
title: Índice Mestre de Conhecimento — Canário 1.0
status: approved
normative: true
owner_scope: governance
depends_on:
  - GOV-001
last_updated: 2026-12-28
---

# Índice Mestre de Conhecimento (`IDX-001`)

Ponto único de roteamento e de **estado vivo do planejamento** para humanos e agentes. Carregue **apenas** os documentos necessários para a tarefa atual ou localize unidades específicas buscando pelo seu ID plano estável.

## 1. Estado Vivo do Planejamento (`GOV-PLAN-001`)

| Bloco | Escopo | Estado | Evidências / Próximo Passo |
| :--- | :--- | :--- | :--- |
| **Bloco 1** | Fundação de Conhecimento, GitHub e Modelo Base de Agentes | `completed` | `IDX-001`, `GOV-001`, `ADR-001`, `ADR-002` |
| **Bloco 2** | Diagnóstico do Legado, Domínio e Requisitos | `completed` | `AUD-001`–`004`, `GOV-003`, `PRD-001`–`004` aprovados |
| **Bloco 3** | Identidade Visual, UX e Design System | `completed` | `GOV-004`, `DS-001`–`002` e `UX-001`–`002` aprovados |
| **Bloco 4** | Arquitetura de Software, Dados e Stack Tecnológica | `completed` | `GOV-005`, `ADR-003`–`006`, `ARC-001`, `DB-001` e `CTR-001` aprovados |
| **Bloco 5** | Processo de Desenvolvimento, Qualidade e Agentes de Construção | `completed` | `GOV-006` e Onda 3 (`AGT-UI-001`, `AGT-BE-001`, `AGT-FE-001`, `AGT-QA-001`) aprovados |
| **Bloco 6** | Estratégia de Implementação Incremental e *Readiness Gate* | `completed` | `GOV-007` aprovado; ***Readiness Gate* (`GOV-GATE-001`) APROVADO** — Fatia 0 liberada |

## 2. Catálogo de Documentos Canônicos

| `doc_id` | Caminho | `status` | `normative` | `owner_scope` | Propósito |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `IDX-001` | [`docs/INDEX.md`](./INDEX.md) | `approved` | `true` | `governance` | Tabela global de roteamento documental e registro de prefixos de IDs. |
| `GOV-001` | [`docs/governance/engineering-foundation.md`](./governance/engineering-foundation.md) | `approved` | `true` | `governance` | Roteiro dos 6 blocos, *Readiness Gate*, padrão documental, governança Git e protocolo de agentes. |
| `GOV-002` | [`docs/governance/legacy-audit-protocol.md`](./governance/legacy-audit-protocol.md) | `approved` | `true` | `governance` | Protocolo somente-leitura de diagnóstico do legado e contratos/pacotes da Onda 1 (`AGT-AUD-001` a `003`). |
| `GOV-003` | [`docs/governance/requirements-engineering-protocol.md`](./governance/requirements-engineering-protocol.md) | `approved` | `true` | `governance` | Protocolo de Descoberta de Produto (triagem, benchmark, *storytelling*) e Engenharia de Requisitos (`AGT-REQ-001`). |
| `GOV-004` | [`docs/governance/ux-and-design-system-protocol.md`](./governance/ux-and-design-system-protocol.md) | `approved` | `true` | `governance` | Protocolo de Identidade Visual (*dark-first*), UX, Laboratório Visual Empírico e Design System (`AGT-DES-001`). |
| `GOV-005` | [`docs/governance/architecture-and-data-protocol.md`](./governance/architecture-and-data-protocol.md) | `approved` | `true` | `governance` | Protocolo de Arquitetura de Software, Dados, Stack (orçamento custo zero) e papel `AGT-ARC-001`. |
| `GOV-006` | [`docs/governance/development-and-quality-process.md`](./governance/development-and-quality-process.md) | `approved` | `true` | `governance` | Processo de desenvolvimento orientado a specs, pirâmide de testes/CI (Postgres Docker) e contratos da Onda 3 (`AGT-UI/BE/FE/QA-001`). |
| `GOV-007` | [`docs/governance/implementation-roadmap.md`](./governance/implementation-roadmap.md) | `approved` | `true` | `governance` | Roteiro incremental das Fatias 0 a 6, escopo da Fatia 0 (*Walking Skeleton*) e verificação formal do *Readiness Gate* (`GOV-GATE-001`). |
| `ADR-001` | [`docs/decisions/ADR-001-knowledge-and-github-governance.md`](./decisions/ADR-001-knowledge-and-github-governance.md) | `approved` | `true` | `governance` | Decisão sobre arquitetura documental, *Frontmatter*, IDs planos e *Trunk-Based* no GitHub. |
| `ADR-002` | [`docs/decisions/ADR-002-progressive-multi-agent-model.md`](./decisions/ADR-002-progressive-multi-agent-model.md) | `approved` | `true` | `governance` | Decisão sobre governança declarativa de agentes no Git e definição progressiva em 3 ondas. |
| `ADR-003` | [`docs/decisions/ADR-003-fullstack-pwa-stack.md`](./decisions/ADR-003-fullstack-pwa-stack.md) | `approved` | `true` | `architecture` | Decisão sobre stack full-stack tipada e PWA-first (React 19, Vite, TanStack, Tailwind v4, Radix UI, Hono RPC, Drizzle). |
| `ADR-004` | [`docs/decisions/ADR-004-zero-cost-hosting-and-database.md`](./decisions/ADR-004-zero-cost-hosting-and-database.md) | `approved` | `true` | `architecture` | Decisão sobre hospedagem e banco em orçamento estrito custo zero (Cloudflare Workers + Neon Postgres São Paulo). |
| `ADR-005` | [`docs/decisions/ADR-005-ios-pwa-offline-sync.md`](./decisions/ADR-005-ios-pwa-offline-sync.md) | `approved` | `true` | `architecture` | Decisão sobre arquitetura real de offline e sincronização para iOS Safari PWA (IndexedDB, Outbox Queue e Foreground Sync). |
| `ADR-006` | [`docs/decisions/ADR-006-web-push-and-cron.md`](./decisions/ADR-006-web-push-and-cron.md) | `approved` | `true` | `architecture` | Decisão sobre Web Push via Web Crypto API nativa (VAPID/RFC 8291) e agendamento com Cloudflare Cron Triggers. |
| `AUD-001` | [`docs/legacy-audit/01-product-and-domain.md`](./legacy-audit/01-product-and-domain.md) | `approved` | `false` | `legacy-audit` | Diagnóstico não-normativo do legado: inventário funcional, entidades e regras de domínio (`AUD-DOM-*`). |
| `AUD-002` | [`docs/legacy-audit/02-ux-and-interface.md`](./legacy-audit/02-ux-and-interface.md) | `approved` | `false` | `legacy-audit` | Diagnóstico não-normativo do legado: navegação, fricção de fluxos, estados, dívida visual e acessibilidade (`AUD-UX-*`). |
| `AUD-003` | [`docs/legacy-audit/03-architecture-and-database.md`](./legacy-audit/03-architecture-and-database.md) | `approved` | `false` | `legacy-audit` | Diagnóstico não-normativo do legado: stack, acoplamento, modelagem/RLS/índices e causa-raiz da lentidão (`AUD-TEC-*`, `AUD-DB-*`). |
| `AUD-004` | [`docs/legacy-audit/04-audit-synthesis.md`](./legacy-audit/04-audit-synthesis.md) | `approved` | `false` | `legacy-audit` | Síntese executiva não-normativa da Onda 1: correlações transversais (`AUD-SYN-*`), riscos críticos e matriz de triagem humana. |
| `PRD-001` | [`docs/product/01-vision-and-scope.md`](./product/01-vision-and-scope.md) | `approved` | `true` | `product` | Visão de produto, pilares de valor, narrativas-chave de uso e fronteira de escopo (`1.0-core`, `horizon-1.1+`, `discarded`). |
| `PRD-002` | [`docs/product/02-domain-and-business-rules.md`](./product/02-domain-and-business-rules.md) | `approved` | `true` | `product` | Linguagem ubíqua, entidades conceituais e regras/fórmulas contábeis canônicas (`BR-001`–`013`). |
| `PRD-003` | [`docs/product/03-functional-requirements.md`](./product/03-functional-requirements.md) | `approved` | `true` | `product` | Requisitos funcionais verificáveis com entradas/saídas e critérios objetivos de aceitação (`REQ-001`–`016`). |
| `PRD-004` | [`docs/product/04-non-functional-and-migration.md`](./product/04-non-functional-and-migration.md) | `approved` | `true` | `product` | Metas mensuráveis de desempenho, PWA/offline, acessibilidade, confiabilidade e política de migração pós-MVP (`NFR-*`). |
| `DS-001` | [`docs/design/01-visual-identity-and-tokens.md`](./design/01-visual-identity-and-tokens.md) | `approved` | `true` | `design` | Identidade visual *dark-first*, 6 princípios inegociáveis de UX/UI, paleta semântica, tipografia (`tabular-nums`) e escala WCAG 2.1 AA (`DS-TOK-*`). |
| `UX-001` | [`docs/design/02-information-architecture-and-flows.md`](./design/02-information-architecture-and-flows.md) | `approved` | `true` | `design` | Mapa único de rotas/URLs, navegação Mobile iOS PWA e Desktop, catálogo do `+`, escopo de filtros e jornadas críticas (`UX-IA-*`, `UX-FLOW-*`). |
| `UX-002` | [`docs/design/03-screens-and-interaction-specs.md`](./design/03-screens-and-interaction-specs.md) | `approved` | `true` | `design` | Anatomia verificável e estados completos (carregamento, vazio, erro, offline, feedback `≤ 50 ms`) de todas as telas principais (`UX-SCR-*`). |
| `DS-002` | [`docs/design/04-component-catalog-and-states.md`](./design/04-component-catalog-and-states.md) | `approved` | `true` | `design` | Catálogo verificável de componentes base, inputs monetários, diálogos acessíveis, WCAG 2.1 AA e regras contra improvisação visual (`DS-COMP-*`). |
| `ARC-001` | [`docs/architecture/01-system-architecture-and-modules.md`](./architecture/01-system-architecture-and-modules.md) | `approved` | `true` | `architecture` | Topologia de deploy, decomposição modular (`MOD-001`–`009`), fronteiras UI/Domínio/Infra, pipeline offline e jobs assíncronos. |
| `DB-001` | [`docs/architecture/02-data-model-and-performance.md`](./architecture/02-data-model-and-performance.md) | `approved` | `true` | `architecture` | Modelagem canônica de dados (`DB-*`), centavos `BIGINT`, `paid_date` SARGable, transações ACID e plano de índices `p95 ≤ 500 ms`. |
| `CTR-001` | [`docs/architecture/03-contracts-and-interfaces.md`](./architecture/03-contracts-and-interfaces.md) | `approved` | `true` | `architecture` | Contratos públicos de API (`CTR-*`), idempotência, envelope de erros estruturados, fila offline e fronteira com `DS-001`/`DS-002`. |

*(Novas pastas e documentos — como `legacy-audit/`, `product/`, `design/` e `architecture/` — são adicionados e indexados aqui sob demanda conforme cada bloco avança).*

## 3. Registro Oficial de Prefixos de IDs Estáveis

Os IDs abaixo são planos (não posicionais) e permanecem estáveis mesmo que seções ou arquivos sejam reorganizados:

| Prefixo | Tipo de Unidade | Exemplo | Caráter Normativo Padrão |
| :--- | :--- | :--- | :--- |
| `IDX-*` | Índices de roteamento documental | `IDX-001` | Normativo |
| `GOV-*` | Regras e artefatos de governança e processo | `GOV-001`, `GOV-DOC-001` | Normativo |
| `ADR-*` | Registros de decisões arquiteturais e de engenharia | `ADR-001` | Normativo (imutável após aprovação) |
| `AUD-*` | Evidências e relatórios de diagnóstico do sistema legado | `AUD-DB-001` | **Não-normativo** (`normative: false`) |
| `PRD-*` | Documentos canônicos de visão, domínio e especificação de produto | `PRD-001` | Normativo |
| `REQ-*` | Requisitos funcionais do Canário 1.0 | `REQ-001` | Normativo |
| `BR-*` | Regras de negócio (*Business Rules*) do domínio | `BR-001` | Normativo |
| `NFR-*` | Requisitos não funcionais e metas mensuráveis | `NFR-PERF-001` | Normativo |
| `UX-*` | Jornadas, fluxos de interação e arquitetura da informação | `UX-FLOW-001` | Normativo |
| `DS-*` | Tokens de identidade visual, componentes e estados do Design System | `DS-TOK-001`, `DS-COMP-001` | Normativo |
| `ARC-*` | Especificações estruturais da arquitetura de software | `ARC-001` | Normativo |
| `MOD-*` | Fronteiras e especificações de módulos do sistema | `MOD-001` | Normativo |
| `DB-*` | Modelagem de dados, índices e diretrizes de persistência | `DB-001` | Normativo |
| `CTR-*` | Contratos públicos e interfaces entre módulos/camadas | `CTR-001` | Normativo |
| `AGT-*` | Contratos de papéis de agentes especializados | `AGT-AUD-001` | Normativo |
| `CR-*` | Solicitações e registros formais de mudança pós-MVP (`docs/changes/CR-NNN-*.md`, `GOV-SCM-001`) | `CR-001` | **Não-normativo** (`normative: false`) |
