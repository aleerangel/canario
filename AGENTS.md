# Constituição Operacional de Agentes — Canário 1.0

Este arquivo define as regras universais e inegociáveis para qualquer agente de IA que atue neste repositório.

## 1. Fonte da Verdade e Recuperação Seletiva de Contexto

1. **O repositório Git (`main`) é a única fonte oficial da verdade.** Histórico de conversas não constitui especificação nem aprovação.
2. **Navegação por divulgação progressiva:** Ao iniciar qualquer tarefa, consulte primeiro [`docs/INDEX.md`](./docs/INDEX.md) ou os ponteiros explícitos do seu *Context Package*. **Não** carregue toda a árvore de documentos na janela de contexto.
3. **Convenção de idioma:** Caminhos, nomes de arquivos, chaves de metadados e prefixos de IDs usam **Inglês**; o conteúdo textual da documentação, **mensagens de commit**, Pull Requests e Issues usam **sempre Português**.

## 2. Validade Normativa e Status de Artefatos

1. Somente documentos com cabeçalho `status: approved` e `normative: true` são vinculantes para design, arquitetura, implementação e testes do Canário 1.0.
2. Documentos com `normative: false` (como diagnósticos do sistema legado em `docs/legacy-audit/`) são **estritamente informativos/históricos**. É **proibido** utilizá-los como especificação ou copiar soluções/estruturas do legado sem requisito aprovado do 1.0.
3. Documentos com `status: draft` ou `status: superseded` não autorizam implementação.

## 3. Limites de Escopo, Autoridade e Git

1. **Escopo restrito:** Respeite estritamente os caminhos permitidos em `read_scope` e `write_scope` definidos para o seu papel ou *Context Package*.
2. **Proteção de decisões:** Nenhum agente tem autoridade para alterar unilateralmente ADRs aprovados (`ADR-*`), contratos fora de seu escopo ou realizar merge direto na branch `main` sem validação explícita do decisor humano.
3. **Integridade de UX/UI:** Qualidade visual e usabilidade são prioridade nº 1 do produto. Nenhum agente de implementação pode criar estilos arbitrários, tokens paralelos ou componentes fora do Design System aprovado.
4. **Integridade Documental:** Antes de encerrar qualquer entrega que crie ou altere documentação, atualize [`docs/INDEX.md`](./docs/INDEX.md), execute `python3 scripts/validate-docs.py` (usando `--strict-approved` ao preparar PR para `main`) e acione a revisão do papel `doc-guardian` (`AGT-GOV-001`).

## 4. Protocolo Obrigatório de Parada (*Escalation*)

É **estritamente proibido improvisar** diante de lacunas. Pare imediatamente e reporte um **Bloqueio Estruturado** ao decisor humano sempre que encontrar:
- Ambiguidade ou ausência de requisito/critério de aceitação necessário para a tarefa;
- Contradição entre dois artefatos marcados como `status: approved`;
- Necessidade técnica de alterar um contrato, componente de UI base ou arquivo fora do seu `write_scope`.

Consulte [`docs/governance/engineering-foundation.md`](./docs/governance/engineering-foundation.md) (`GOV-001`) caso precise verificar detalhes formais de metadados, estrutura de *Context Packages* ou ciclo de vida.
