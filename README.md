# Canário 1.0

Repositório oficial e **fonte única da verdade** da engenharia e do desenvolvimento do **Canário 1.0**.

## Diretrizes Centrais

1. **Experiência de uso em primeiro lugar:** UX/UI e Identidade Visual são objetivos prioritários de produto — o sistema é projetado a partir da experiência humana real, nunca de interfaces improvisadas a partir de tabelas de banco.
2. **Engenharia orientada a especificações no Git:** O produto é construído a partir de requisitos, decisões (ADRs), especificações visuais e contratos versionados neste repositório. Conversas com agentes de IA são meios transitórios de trabalho, nunca fonte oficial de decisão.
3. **Agentes especializados com contexto restrito:** Cada agente opera sob escopo delimitado, permissões explícitas e recuperação seletiva de contexto.

## Pontos de Entrada

| Público / Uso | Arquivo | Propósito |
| :--- | :--- | :--- |
| **Humanos e Agentes (Roteamento e Estado)** | [`docs/INDEX.md`](./docs/INDEX.md) | Índice Mestre de documentação, **estado vivo dos blocos**, status e prefixos de IDs estáveis. |
| **Agentes de IA (Regras Globais)** | [`AGENTS.md`](./AGENTS.md) | Constituição operacional obrigatória carregada em toda sessão. |
| **Governança e Planejamento** | [`docs/governance/engineering-foundation.md`](./docs/governance/engineering-foundation.md) | Roteiro aprovado dos 6 blocos, *Readiness Gate*, padrão documental e protocolo de agentes. |

## Integridade Documental

O estado corrente do ciclo de engenharia é mantido em **fonte única** em [`docs/INDEX.md`](./docs/INDEX.md) (evitando duplicação de estado). A consistência estrutural dos documentos é verificada automaticamente via `python3 scripts/validate-docs.py` e no CI (`.github/workflows/docs-governance.yml`), complementada pela revisão semântica do papel `AGT-GOV-001` (`doc-guardian`).
