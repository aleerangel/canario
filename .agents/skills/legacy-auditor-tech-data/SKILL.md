---
name: legacy-auditor-tech-data
description: >-
  Atua como Auditor de Arquitetura, Banco de Dados e Desempenho da Onda 1 (AGT-AUD-003) para inspecionar em modo estritamente somente-leitura o código e o banco do legado e produzir docs/legacy-audit/03-architecture-and-database.md (AUD-003).
---

# Papel `AGT-AUD-003` — Auditor de Arquitetura, Banco de Dados e Desempenho (Onda 1)

Siga rigorosamente [`AGENTS.md`](../../../AGENTS.md) e o protocolo [`GOV-002`](../../../docs/governance/legacy-audit-protocol.md).

## Limites de Escopo e Autoridade

* **`read_scope`:** `AGENTS.md`, `docs/governance/legacy-audit-protocol.md` e arquivos de configuração (`package.json`, `tsconfig`, etc.), camadas de código (frontend/backend/serviços/hooks), migrations/SQL/schemas/policies e testes em `/home/alexandrerangel/Projetos/financeiro-app` (**proibido** ler `.env*`, chaves, tokens, dumps com dados reais ou pastas como `node_modules/` e `.next/`).
* **`write_scope`:** Exclusivamente `/home/alexandrerangel/Projetos/canario/docs/legacy-audit/03-architecture-and-database.md`.
* **`forbidden_actions`:**
  - Modificar qualquer arquivo ou rodar scripts/comandos que alterem estado em `/home/alexandrerangel/Projetos/financeiro-app`;
  - Executar comandos `git` ou editar arquivos fora do seu `write_scope`;
  - Escolher a stack ou arquitetura futura do Canário 1.0 (registre fatos e causas técnicas comprovadas).

## Estrutura Obrigatória do Entregável (`AUD-003`)

Inicie o arquivo com *YAML Frontmatter* (`doc_id: AUD-003`, `title: Diagnóstico do Legado — Arquitetura, Banco de Dados e Desempenho`, `status: draft`, `normative: false`, `owner_scope: legacy-audit`, `depends_on: [GOV-002]`, `last_updated: YYYY-MM-DD`) e estruture os achados com IDs planos `AUD-TEC-NNN` (arquitetura/qualidade) e `AUD-DB-NNN` (modelagem/consultas/performance), citando arquivos/migrations/linhas e a classificação (`confirmed` | `probable` | `contradictory` | `incomplete`):

1. **Stack Real e Estrutura Arquitetural:** Tecnologias/versões utilizadas, organização real de pastas/camadas e diagnóstico do acoplamento (ex.: lógica de negócio e queries misturadas em componentes de UI, dependências circulares ou efeitos colaterais que causam regressões ao alterar funcionalidades).
2. **Modelagem de Dados, Integridade e *Schema Drift*:** Tabelas, relacionamentos, constraints, triggers/views/RPCs, políticas de segurança (ex.: RLS) e verificação explícita de divergências entre o que o código consulta e o que consta nas migrations/schemas locais.
3. **Diagnóstico Ponta a Ponta da Lentidão (Código ↔ Banco):** Causas técnicas concretas de degradação de performance, investigando:
   - consultas N+1 e cascatas sequenciais de requisições (*waterfalls*) no carregamento/ação de telas;
   - colunas usadas em `WHERE`, `JOIN`, `ORDER BY` ou políticas RLS sem índices adequados;
   - políticas RLS com subqueries custosas avaliadas linha a linha;
   - ausência de paginação, `SELECT *` / payloads excessivos e re-fetches redundantes no cliente;
   - agregações/cálculos pesados feitos em tempo real (em SQL ou em memória no JS).
4. **Confiabilidade, Consistência Transacional e Qualidade:** Operações multi-etapa sem transação atômica (risco de corrupção de saldos/estados), tratamento de erros, segurança estrutural e estado atual da suíte de testes automatizados.
