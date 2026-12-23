---
doc_id: ADR-001
title: Arquitetura de Conhecimento, Indexação e Governança no GitHub
status: approved
normative: true
owner_scope: governance
depends_on: []
superseded_by: null
last_updated: 2026-12-23
---

# `ADR-001` — Arquitetura de Conhecimento, Indexação e Governança no GitHub

## 1. Contexto e Problema

Na versão anterior do Canário, o conhecimento relevante ficou disperso em conversas com ferramentas de IA, gerando perda de contexto, contradições entre partes do sistema e acúmulo de remendos.

Para o Canário 1.0, o GitHub deve atuar como única fonte oficial da verdade, permitindo que humanos e agentes especializados recuperem apenas o contexto necessário para cada tarefa sem carregar toda a documentação. Ao mesmo tempo, o mecanismo de organização não pode introduzir burocracia excessiva nem metadados duplicados que fiquem rapidamente dessincronizados (*documentation drift*).

## 2. Alternativas Consideradas

1. **Markdown livre em pastas sem IDs nem metadados formais:** custo inicial quase zero, mas sem rastreabilidade estável quando textos mudam, sem distinção formal entre rascunho/diagnóstico e especificação aprovada, e com alto consumo de contexto pelos agentes.
2. **Roteamento enxuto (`docs/INDEX.md`) + *YAML Frontmatter* embutido + IDs planos estáveis + *Trunk-Based* enxuto (`main` protegida):** um único índice mestre de roteamento (com subíndices apenas se um domínio crescer muito), metadados e grafo `depends_on` dentro do cabeçalho do próprio arquivo Markdown, IDs planos não posicionais e branches curtas por tarefa/agente integradas em `main` após aprovação humana.
3. **Multi-índices manuais (3 níveis) + catálogo YAML/JSON externo paralelo + IDs hierárquicos em árvore (`001.01.02`) + *GitFlow* completo:** controle teórico detalhado, mas alto custo de manutenção manual (editar até quatro arquivos por mudança), alto risco de dessincronização entre catálogo e texto, fragilidade dos IDs posicionais diante de reorganizações e cerimônia de Git desproporcional para 1 decisor humano coordenando agentes.
4. **Busca vetorial / RAG sobre documentação:** inadequada como mecanismo primário de engenharia, pois a recuperação probabilística pode omitir restrições normativas obrigatórias.

## 3. Decisão

Adotar a **Alternativa 2**, com as seguintes regras estruturais detalhadas em [`GOV-001`](../governance/engineering-foundation.md):

1. **Roteamento determinístico:** [`docs/INDEX.md`](../INDEX.md) atua como ponto único de entrada documental. Pastas são criadas apenas sob demanda.
2. **Metadados no próprio arquivo:** Uso obrigatório de *YAML Frontmatter* (`doc_id`, `title`, `status`, `normative`, `owner_scope`, `depends_on`, `last_updated`) nos documentos oficiais, eliminando catálogos externos mantidos manualmente.
3. **IDs planos estáveis e DRY documental:** Unidades normativas recebem IDs planos com prefixo semântico em Inglês (`REQ-*`, `BR-*`, `UX-*`, `DS-*`, `ADR-*`, `CTR-*`, etc.). Cada regra é definida em um único local canônico e apenas referenciada pelos demais.
4. **Convenção de idioma:** Caminhos, nomes de arquivos, chaves de metadados e prefixos de IDs em **Inglês**; conteúdo textual, **mensagens de commit**, Pull Requests e Issues **sempre em Português**.
5. **Isolamento de material não-normativo:** Diagnósticos (como auditoria do legado) recebem `normative: false` e não podem ser usados como especificação de implementação.
6. **Governança Git:** *Trunk-Based Development* com `main` restrita a artefatos/códigos aprovados pelo decisor humano, branches curtas por tarefa/agente, separação entre especificações vivas (estado atual) e ADRs imutáveis criados seletivamente para decisões de alto impacto.

## 4. Consequências

* **Positivas:** Recuperação determinística e econômica de contexto para agentes; zero duplicação manual entre texto e catálogo de metadados; facilidade futura de criar um script leve de CI que leia os cabeçalhos YAML para validar links, unicidade de IDs e impacto de mudanças via `depends_on`.
* **Trade-offs e cuidados:** Exige disciplina leve para manter [`docs/INDEX.md`](../INDEX.md) atualizado sempre que um novo arquivo oficial for criado e manter os documentos modulares curtos (~200–300 linhas).
