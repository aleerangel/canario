---
doc_id: GOV-003
title: Protocolo de Descoberta de Produto, Engenharia de Requisitos e Papel AGT-REQ-001
status: approved
normative: true
owner_scope: governance
depends_on:
  - GOV-001
  - ADR-001
  - ADR-002
  - AUD-001
  - AUD-004
last_updated: 2026-12-23
---

# Protocolo de Descoberta de Produto e Engenharia de Requisitos (`GOV-003`)

Este documento estrutura a condução da etapa de **Descoberta de Produto e Engenharia de Requisitos** do Canário 1.0 (conclusão do **Bloco 2**) e especifica o primeiro especialista da **Onda 2**: `AGT-REQ-001` (*Engenheiro de Produto, Requisitos e Domínio*).

---

## 1. Premissas-Semente Já Aprovadas (`GOV-REQ-001`)

O trabalho de descoberta e requisitos parte das seguintes decisões iniciais já tomadas pelo decisor humano (não devendo reabri-las sem solicitação explícita):

1. **Modelo de titularidade:** Produto estritamente **single-user** no 1.0 (sem múltiplos logins, equipes ou permissões RBAC por organização).
2. **Autenticação:** Manutenção de login via **Google OAuth**.
3. **Reposicionamento de produto:** Foco primário em um excelente aplicativo de **Finanças Pessoais**, com uma camada comercial **enxuta e simplificada** (capacidade de lançar produtos/serviços, identificar clientes e incorporar satélites selecionados criteriosa e pontualmente, abandonando o peso de um ERP multi-segmento complexo).
4. **Prioridade nº 1:** Experiência de uso (UX/UI), clareza cognitiva e prazer de utilização prevalecem sobre volume de funcionalidades.
5. **Continuidade de dados:** Haverá **migração obrigatória dos dados reais** hoje armazenados no sistema legado (`financeiro-app`).

---

## 2. Método: Descoberta Dinâmica + Convergência Rigorosa (`GOV-REQ-002`)

Para evitar que o Canário 1.0 seja apenas uma cópia enxuta do legado — e ao mesmo tempo impedir que ideias novas inflem o escopo sem controle —, `AGT-REQ-001` deve conduzir uma colaboração dinâmica em **quatro movimentos iterativos**, salvando checkpoints incrementais na branch `docs/product-requirements`:

1. **Movimento 1 — Triagem do Existente e Requisitos Já Claros:**
   - Avaliar com o decisor humano os módulos existentes no legado (`AUD-001` e `AUD-004`), decidindo o que permanece, o que é simplificado e o que sai, além de capturar imediatamente os requisitos que o decisor já tem definidos.
2. **Movimento 2 — Exploração de Mercado, Ideação e *Storytelling*:**
   - Realizar **análise comparativa de mercado** (via pesquisa web sobre aplicativos modernos de referência em finanças pessoais e gestão leve para autônomos: pontos fortes, padrões de fluidez e queixas recorrentes de usuários).
   - Utilizar ***storytelling* aplicado** (narrativas curtas de situações reais da rotina do usuário com seu dinheiro pessoal, cartões, caixinhas e atendimentos/clientes) para explorar ideias de forma concreta, dinâmica e provocativa.
   - **Filtro Obrigatório de Parcimônia (anti-*scope creep*):** toda ideia gerada na exploração deve ser explicitamente classificada pelo decisor em:
     - `1.0-core` — Entra no escopo obrigatório do Canário 1.0;
     - `horizon-1.1+` — Boa ideia registrada para evolução futura (para que a arquitetura não crie bloqueios), mas fora da implementação do 1.0;
     - `discarded` — Descartada.
3. **Movimento 3 — Fechamento de Domínio e Regras Contábeis Canônicas (`BR-*`):**
   - Definir glossário único, entidades conceituais, estados e fórmulas matemáticas/contábeis canônicas para o escopo aprovado, eliminando integralmente ambiguidades e contradições apontadas em `AUD-001`/`AUD-004`.
4. **Movimento 4 — Especificação Verificável, NFRs e Destino dos Dados Reais (`REQ-*`, `NFR-*`):**
   - Consolidar requisitos funcionais orientados a **intenção e resultado** (sem desenhar modais, abas ou cliques específicos, preservando liberdade total para o **Bloco 3 — UX/Design System**).
   - Quantificar requisitos não funcionais (fluidez/latência, dispositivos, fuso/precisão monetária, privacidade) e mapear o **destino exato dos dados reais do legado** na migração (inclusive para módulos simplificados ou removidos).

---

## 3. Artefatos Modulares de Saída e Critérios de Conclusão (`GOV-REQ-003`)

O papel `AGT-REQ-001` opera na branch `docs/product-requirements` (**proibido** ler o código bruto de `../financeiro-app`; o conhecimento do legado vem exclusivamente de `AUD-001` a `AUD-004`) e produz quatro documentos modulares (~150–250 linhas cada) em `docs/product/`:

| `doc_id` | Caminho | Conteúdo Obrigatório |
| :--- | :--- | :--- |
| `PRD-001` | `docs/product/01-vision-and-scope.md` | Visão e posicionamento, narrativas-chave de uso (*storytelling* de referência para UX), fronteira `1.0-core` vs. `horizon-1.1+` vs. `out-of-scope` e matriz de destino dos módulos do legado. |
| `PRD-002` | `docs/product/02-domain-and-business-rules.md` | Linguagem ubíqua (glossário), entidades conceituais/estados e regras/fórmulas contábeis canônicas (`BR-*`). |
| `PRD-003` | `docs/product/03-functional-requirements.md` | Requisitos funcionais (`REQ-*`) agrupados por capacidade, com entradas/saídas lógicas e critérios objetivos de aceitação (sem prescrição prematura de layout/UI). |
| `PRD-004` | `docs/product/04-non-functional-and-migration.md` | Metas mensuráveis de desempenho/fluidez, dispositivos, segurança/privacidade e requisitos/regras de transformação para migração dos dados reais (`NFR-*`). |

### *Exit Gate* do Bloco 2 (para liberação do Bloco 3 — Identidade Visual, UX e Design System)

1. `PRD-001` a `PRD-004` revisados e aprovados pelo decisor humano (`status: approved`), sem contradições contábeis pendentes, registrados em `docs/INDEX.md` (com atualização do estado do Bloco 2 para `completed`) e validados via `python3 scripts/validate-docs.py --strict-approved` + revisão do subagente `doc-guardian` (`AGT-GOV-001`).
2. Todos os 14 módulos e conjuntos de dados reais identificados em `AUD-001` possuem destino funcional e regra de migração explícitos.
3. Distinção clara entre o que entra no `1.0-core` e o que pertence ao `horizon-1.1+`.
