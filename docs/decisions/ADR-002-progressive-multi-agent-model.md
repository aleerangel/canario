---
doc_id: ADR-002
title: Modelo Operacional Declarativo e Progressivo de Múltiplos Agentes
status: approved
normative: true
owner_scope: governance
depends_on:
  - ADR-001
superseded_by: null
last_updated: 2026-12-23
---

# `ADR-002` — Modelo Operacional Declarativo e Progressivo de Múltiplos Agentes

## 1. Contexto e Problema

O desenvolvimento do Canário 1.0 utilizará agentes especializados com escopo curto, contexto mínimo e limites claros de autoridade. Entretanto, há dois erros opostos a evitar:

1. **Conversa única monolítica até a fase de código:** concentrar auditoria do legado, requisitos, identidade visual/UX e arquitetura em uma única janela de contexto degradaria a atenção do modelo e contaminaria o novo projeto com o código legado.
2. **Definição prematura ou meta-engenharia:** definir todos os agentes de implementação antes de conhecer a arquitetura e o Design System — ou construir um framework externo complexo de orquestração multiagente antes do próprio produto — geraria burocracia desconectada das necessidades reais do sistema.

## 2. Alternativas Consideradas

1. **Prompts manuais soltos em conversas separadas:** sem custo inicial, mas sujeito a esquecimento de restrições, deriva de instruções fora do controle de versão e colisão de edições no mesmo diretório local.
2. **Governança declarativa no Git (`AGENTS.md` + Papéis sob divulgação progressiva em 3 ondas + *Context Package* por ponteiros):** regras universais curtas na raiz (`AGENTS.md`), contratos de papéis definidos *just-in-time* conforme o projeto avança (armazenáveis em `.agents/skills/<role>/SKILL.md` para não poluir contexto alheio), tarefas acionadas por ponteiros de IDs/caminhos e isolamento por branch/*worktree*.
3. **Orquestrador multiagente externo em código (ex.: framework customizado via API):** alto controle programático, porém custo elevado de engenharia paralela antes do produto e baixa fluidez para decisões visuais e arquiteturais interativas com o humano.

## 3. Decisão

Adotar a **Alternativa 2**, regulamentada em [`GOV-001`](../governance/engineering-foundation.md):

1. **Constituição mínima automática:** Manter [`AGENTS.md`](../../AGENTS.md) na raiz com regras globais enxutas (roteamento via `docs/INDEX.md`, respeito a `status`/`normative`, limites de escrita, proteção do Design System e protocolo obrigatório de parada em caso de ambiguidade).
2. **Definição de agentes em 3 ondas (*just-in-time*):**
   - *Onda 1:* Auditores somente-leitura para diagnóstico isolado do legado (Bloco 2);
   - *Onda 2:* Especialistas enxutos de concepção, Identidade Visual/UX/Design System e Arquitetura/Dados (Blocos 2 a 4);
   - *Onda 3:* Agentes de construção, governança de UI/Design System e verificação de qualidade ajustados à arquitetura e à stack aprovadas (Bloco 5+).
3. **Acionamento flexível sob o mesmo contrato:** O mesmo Contrato de Papel (`AGT-*`) e o mesmo formato de *Context Package* suportam tanto **conversas separadas dedicadas** (para trabalho iterativo com o humano) quanto **subagentes isolados** em branches/*worktrees* próprias (para tarefas fechadas e paralelizáveis).
4. **Sincronização exclusiva via Git e parada obrigatória (*Escalation*):** Agentes não dependem de memória de outras conversas nem improvisam diante de lacunas; conflitos ou omissões geram bloqueio estruturado para decisão humana.

## 4. Consequências

* **Positivas:** Portabilidade total no GitHub (Markdown puro, sem aprisionamento a memória de chat); economia de contexto por divulgação progressiva; contenção forte contra improvisação visual ou arquitetural.
* **Trade-offs e cuidados:** [`AGENTS.md`](../../AGENTS.md) deve permanecer curto (~40–60 linhas) para não consumir contexto desnecessário em todas as sessões; na Onda 2, a quantidade de papéis deve continuar enxuta para não transformar o decisor humano em roteador manual excessivo entre conversas.
