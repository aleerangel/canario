---
doc_id: GOV-001
title: Fundação de Engenharia, Governança e Modelo de Agentes
status: approved
normative: true
owner_scope: governance
depends_on:
  - ADR-001
  - ADR-002
last_updated: 2026-12-23
---

# Fundação de Engenharia, Governança e Modelo de Agentes (`GOV-001`)

Este documento consolida a estrutura de planejamento do **Canário 1.0**, as regras da arquitetura de conhecimento no GitHub e o protocolo operacional para trabalho com agentes especializados.

---

## 1. Organização do Planejamento e Prontidão

### `GOV-PLAN-001` — Roteiro Macro Pré-Implementação (6 Blocos)

O planejamento antecede qualquer implementação de código de produto e segue seis blocos encadeados por dependência técnica estrita:

1. **Bloco 1 — Fundação de Conhecimento, GitHub e Modelo Base de Agentes:** Estrutura documental com leitura seletiva, fluxo de decisões no Git e regras universais de operação de agentes.
2. **Bloco 2 — Diagnóstico do Legado, Domínio e Requisitos:** Auditoria somente-leitura do Canário legado local (com agentes isolados da Onda 1) cobrindo funcionalidades/regras, atritos de UX/UI e gargalos reais de banco, seguida da definição de visão, escopo fechado, regras de domínio e requisitos mensuráveis do Canário 1.0.
3. **Bloco 3 — Identidade Visual, UX e Design System (Prioridade nº 1 de Produto):** Direção estética, tokens visuais, arquitetura da informação, fluxos orientados a tarefas reais e especificação verificável de componentes e estados de interface (vazio, carregamento, erro, sucesso, responsividade e acessibilidade) antes do desenho das APIs e tabelas.
4. **Bloco 4 — Arquitetura de Software, Dados e Stack Tecnológica:** Decomposição modular, contratos internos, modelagem e estratégia de desempenho de banco de dados (guiadas pelo domínio do Bloco 2 e pelas exigências de fluidez da UX do Bloco 3) e seleção fundamentada da stack.
5. **Bloco 5 — Processo de Desenvolvimento, Qualidade e Agentes de Construção:** Fluxo de execução orientado a especificações e critérios de aceitação, estratégia de testes/CI (negócio, contratos, desempenho e conformidade visual/UI) e definição da Onda 3 de agentes.
6. **Bloco 6 — Estratégia de Implementação Incremental e *Readiness Gate*:** Sequenciamento da construção iniciando pelas fundações de Design System + Arquitetura validadas em uma primeira fatia vertical piloto (*walking skeleton*).

### `GOV-GATE-001` — Critérios Objetivos de Prontidão (*Readiness Gate*)

A implementação do produto só pode ser iniciada quando **todos** os seis critérios abaixo estiverem verificados em `main`:

1. **Fonte da verdade operacional:** Requisitos, decisões e especificações iniciais estão versionados e indexados em [`docs/INDEX.md`](../INDEX.md), permitindo contexto seletivo sem histórico de chat.
2. **Escopo do 1.0 fechado e não ambíguo:** O que pertence e o que não pertence ao 1.0 está explícito, com metas não funcionais quantificadas.
3. **UX, Identidade Visual e Design System especificados:** Jornadas, tokens, componentes base e estados de interação estão definidos de modo que nenhum agente implementador precise improvisar decisões estéticas ou de fluxo.
4. **Fronteiras e dados decididos:** Módulos, contratos, stack e modelagem central de dados estão aprovados e respaldados por ADRs, endereçando as causas de acoplamento e lentidão do passado.
5. **Qualidade e contenção de regressão definidas:** O fluxo de verificação automatizada (testes e CI) para aceitar código em `main` está especificado.
6. **Agentes delimitados:** Os agentes necessários para a construção têm escopos, permissões e formato de *Context Package* prontos para validação na fatia vertical piloto.

---

## 2. Arquitetura Documental e Rastreabilidade

Conforme justificado em [`ADR-001`](../decisions/ADR-001-knowledge-and-github-governance.md):

* **`GOV-DOC-001` (Idioma):** Caminhos, nomes de arquivos, chaves YAML e prefixos de IDs são escritos em **Inglês**; o conteúdo dos documentos, **mensagens de commit**, Pull Requests e Issues são escritos **sempre em Português**.
* **`GOV-DOC-002` (Cabeçalho Obrigatório — *YAML Frontmatter*):** Todo documento oficial dentro de `docs/` deve iniciar com:
  ```yaml
  ---
  doc_id: <PREFIX-NNN>
  title: <Título descritivo em Português>
  status: draft | approved | superseded
  normative: true | false
  owner_scope: <escopo responsável>
  depends_on: [<lista de doc_ids ou item IDs dos quais este documento depende>]
  last_updated: YYYY-MM-DD
  ---
  ```
  ADRs incluem adicionalmente o campo `superseded_by: null | ADR-NNN`.
* **`GOV-DOC-003` (DRY Documental e Modularidade):** Cada regra, requisito, decisão ou componente possui **um único local canônico de definição** sob um ID plano estável. Outros documentos devem referenciar esse ID em vez de copiar a explicação. Documentos devem ser mantidos enxutos e modulares (faixa-alvo de ~200–300 linhas por arquivo temático), criando pastas somente sob demanda e registrando todo novo documento em [`docs/INDEX.md`](../INDEX.md).
* **`GOV-DOC-004` (Isolamento Não-Normativo):** Artefatos diagnósticos ou históricos (ex.: auditoria do legado) devem declarar `normative: false`. Agentes de concepção/implementação do Canário 1.0 não podem tratá-los como requisitos aprovados.
* **`GOV-DOC-005` (Defesa Documental em 3 Camadas e Papel `AGT-GOV-001`):**
  1. *Fonte única de estado vivo:* O progresso corrente dos blocos mora exclusivamente na seção `Estado Vivo do Planejamento` de [`docs/INDEX.md`](../INDEX.md); `README.md` permanece perene.
  2. *Validação determinística (Local e CI):* O script `scripts/validate-docs.py` (executado automaticamente em `.github/workflows/docs-governance.yml`) valida cabeçalhos YAML, paridade 1:1 com `docs/INDEX.md`, unicidade de IDs, grafo `depends_on`, links relativos e bloqueio de `status: draft` em PRs/merges para `main` (`--strict-approved`).
  3. *Guardião Semântico (`AGT-GOV-001` / skill `doc-guardian`):* Subagente dedicado exclusivamente à integridade documental, acionado antes do fechamento de entregas/PRs para verificar coerência semântica, violações de DRY, modularidade e impacto sobre dependentes (`--impact <DOC_ID>`).

---

## 3. Governança no Git/GitHub e Registro de Decisões

* **`GOV-GIT-001` (*Trunk-Based* com `main` Protegida):** A branch `main` representa exclusivamente o estado revisado e aprovado pelo decisor humano. Trabalhos de agentes especialistas e unidades de implementação ocorrem em branches curtas isoladas (ex.: `audit/...`, `docs/...`, `design/...`, `feat/...`) submetidas a revisão de *diff* / Pull Request antes de integração em `main`.
* **`GOV-GIT-002` (Ciclo de Estados):**
  * `draft`: proposta em construção/revisão em branch de trabalho; não vinculante e bloqueada pelo CI em merges para `main`.
  * `approved`: verdade vigente validada pelo decisor humano (promovida no commit final do PR após aprovação humana, antes do merge em `main`).
  * `superseded`: artefato substituído por versão/decisão posterior; mantido apenas para histórico quando aplicável (como em ADRs).
* **`GOV-GIT-003` (Specs Vivas vs. ADRs Seletivos):**
  * *Especificações vivas* (requisitos, Design System, arquitetura, contratos) refletem apenas o estado atual aprovado, sem acumular histórico obsoleto no corpo do texto.
  * *ADRs* (`docs/decisions/ADR-NNN-<slug>.md`) registram decisões estruturais com alto custo de reversão ou impacto transversal (contexto, alternativas avaliadas, decisão e consequências). ADRs aprovados são imutáveis; mudanças futuras geram novo ADR atualizando `superseded_by` no anterior.

---

## 4. Modelo Operacional de Agentes

Conforme justificado em [`ADR-002`](../decisions/ADR-002-progressive-multi-agent-model.md):

### `GOV-AGT-001` — Camada de Governança e Definição Progressiva em 3 Ondas (*Just-in-Time*)

A coordenação transversal do repositório opera com dois papéis permanentes de governança — `AGT-GOV-000` (`engineering-governance-lead`, condução dos blocos e *Exit Gates*, permitindo rotação limpa de conversas de governança sem perda de método) e `AGT-GOV-001` (`doc-guardian`, integridade documental). Os demais agentes especialistas são criados apenas quando seu escopo real e suas fronteiras de entrada/saída estão definidos:

1. **Onda 1 — Diagnóstico do Legado (Bloco 2):** Agentes estritamente somente-leitura sobre o sistema legado local, gerando relatórios `normative: false` sem contaminar o contexto do Canário 1.0.
2. **Onda 2 — Concepção, Design e Arquitetura (Blocos 2 a 4):** Poucos papéis especialistas coesos (Requisitos/Domínio, Identidade Visual + UX/Design System, Arquitetura/Dados) alinhados via artefatos em `main`.
3. **Onda 3 — Construção, UI e Qualidade (Bloco 5+):** Agentes de escopo curto desenhados sob medida para os módulos e o Design System aprovados (incluindo separação estrita entre governança/componentes do Design System, implementação de módulos e verificação de qualidade).

### `GOV-AGT-002` — Contrato de Papel (*Role Spec*)

Cada papel aprovado deve possuir definição versionada no repositório (ativável sob divulgação progressiva em `.agents/skills/<role-name>/SKILL.md`), especificando obrigatoriamente:
- `role_id` (`AGT-*`) e responsabilidade única;
- `read_scope`: documentos/caminhos permitidos para leitura;
- `write_scope`: caminhos estritos onde o agente pode criar ou editar arquivos;
- `forbidden_actions`: decisões que o agente está proibido de tomar unilateralmente;
- formato esperado dos entregáveis.

### `GOV-AGT-003` — Pacote de Contexto (*Context Package*)

Toda tarefa delegada a um agente (seja em conversa dedicada conduzida com o humano, seja via subagente isolado em branch/*worktree* própria) deve ser iniciada por ponteiros determinísticos, nunca por cópia informal de textos longos:

```yaml
task_id: <identificador curto>
role: <role_id / skill ativada>
branch: <branch isolada de trabalho>
objective: <objetivo verificável em 1-3 frases>
inputs:
  - <doc_id ou item IDs obrigatórios, ex.: REQ-004, DS-COMP-002, ADR-003>
write_scope:
  - <caminhos exatos autorizados para escrita>
acceptance_criteria:
  - <critérios objetivos para considerar a entrega concluída>
```

### `GOV-AGT-004` — Protocolo de Bloqueio e Sincronização

1. Agentes comunicam resultados entre si **exclusivamente por meio de artefatos versionados e aprovados no repositório**, nunca por dependência da memória de outra conversa.
2. Quando um agente identificar lacuna, ambiguidade ou conflito com artefato `approved`, deve interromper a alteração afetada e emitir um **Relatório de Bloqueio** contendo: (a) ID/arquivo onde ocorreu o impasse; (b) descrição objetiva do conflito ou lacuna; (c) opções técnicas identificadas para decisão humana.
