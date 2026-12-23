---
doc_id: IDX-001
title: Índice Mestre de Conhecimento — Canário 1.0
status: approved
normative: true
owner_scope: governance
depends_on:
  - GOV-001
last_updated: 2026-12-23
---

# Índice Mestre de Conhecimento (`IDX-001`)

Ponto único de roteamento e de **estado vivo do planejamento** para humanos e agentes. Carregue **apenas** os documentos necessários para a tarefa atual ou localize unidades específicas buscando pelo seu ID plano estável.

## 1. Estado Vivo do Planejamento (`GOV-PLAN-001`)

| Bloco | Escopo | Estado | Evidências / Próximo Passo |
| :--- | :--- | :--- | :--- |
| **Bloco 1** | Fundação de Conhecimento, GitHub e Modelo Base de Agentes | `completed` | `IDX-001`, `GOV-001`, `ADR-001`, `ADR-002` |
| **Bloco 2** | Diagnóstico do Legado, Domínio e Requisitos | `in_progress` | Auditoria concluída (`AUD-001`–`004`); protocolo `GOV-003` aprovado; próximo: gerar `PRD-001`–`004` |
| **Bloco 3** | Identidade Visual, UX e Design System | `pending` | Depende da conclusão de `PRD-001`–`004` |
| **Bloco 4** | Arquitetura de Software, Dados e Stack Tecnológica | `pending` | Depende dos Blocos 2 e 3 |
| **Bloco 5** | Processo de Desenvolvimento, Qualidade e Agentes de Construção | `pending` | Depende dos Blocos 3 e 4 |
| **Bloco 6** | Estratégia de Implementação Incremental e *Readiness Gate* | `pending` | Depende dos Blocos 1 a 5 |

## 2. Catálogo de Documentos Canônicos

| `doc_id` | Caminho | `status` | `normative` | `owner_scope` | Propósito |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `IDX-001` | [`docs/INDEX.md`](./INDEX.md) | `approved` | `true` | `governance` | Tabela global de roteamento documental e registro de prefixos de IDs. |
| `GOV-001` | [`docs/governance/engineering-foundation.md`](./governance/engineering-foundation.md) | `approved` | `true` | `governance` | Roteiro dos 6 blocos, *Readiness Gate*, padrão documental, governança Git e protocolo de agentes. |
| `GOV-002` | [`docs/governance/legacy-audit-protocol.md`](./governance/legacy-audit-protocol.md) | `approved` | `true` | `governance` | Protocolo somente-leitura de diagnóstico do legado e contratos/pacotes da Onda 1 (`AGT-AUD-001` a `003`). |
| `GOV-003` | [`docs/governance/requirements-engineering-protocol.md`](./governance/requirements-engineering-protocol.md) | `approved` | `true` | `governance` | Protocolo de Descoberta de Produto (triagem, benchmark, *storytelling*) e Engenharia de Requisitos (`AGT-REQ-001`). |
| `ADR-001` | [`docs/decisions/ADR-001-knowledge-and-github-governance.md`](./decisions/ADR-001-knowledge-and-github-governance.md) | `approved` | `true` | `governance` | Decisão sobre arquitetura documental, *Frontmatter*, IDs planos e *Trunk-Based* no GitHub. |
| `ADR-002` | [`docs/decisions/ADR-002-progressive-multi-agent-model.md`](./decisions/ADR-002-progressive-multi-agent-model.md) | `approved` | `true` | `governance` | Decisão sobre governança declarativa de agentes no Git e definição progressiva em 3 ondas. |
| `AUD-001` | [`docs/legacy-audit/01-product-and-domain.md`](./legacy-audit/01-product-and-domain.md) | `approved` | `false` | `legacy-audit` | Diagnóstico não-normativo do legado: inventário funcional, entidades e regras de domínio (`AUD-DOM-*`). |
| `AUD-002` | [`docs/legacy-audit/02-ux-and-interface.md`](./legacy-audit/02-ux-and-interface.md) | `approved` | `false` | `legacy-audit` | Diagnóstico não-normativo do legado: navegação, fricção de fluxos, estados, dívida visual e acessibilidade (`AUD-UX-*`). |
| `AUD-003` | [`docs/legacy-audit/03-architecture-and-database.md`](./legacy-audit/03-architecture-and-database.md) | `approved` | `false` | `legacy-audit` | Diagnóstico não-normativo do legado: stack, acoplamento, modelagem/RLS/índices e causa-raiz da lentidão (`AUD-TEC-*`, `AUD-DB-*`). |
| `AUD-004` | [`docs/legacy-audit/04-audit-synthesis.md`](./legacy-audit/04-audit-synthesis.md) | `approved` | `false` | `legacy-audit` | Síntese executiva não-normativa da Onda 1: correlações transversais (`AUD-SYN-*`), riscos críticos e matriz de triagem humana. |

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
