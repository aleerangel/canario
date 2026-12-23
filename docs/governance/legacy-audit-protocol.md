---
doc_id: GOV-002
title: Protocolo de Diagnóstico do Legado e Especificação da Onda 1 de Agentes
status: approved
normative: true
owner_scope: governance
depends_on:
  - GOV-001
  - ADR-001
  - ADR-002
last_updated: 2026-12-23
---

# Protocolo de Diagnóstico do Legado e Onda 1 de Agentes (`GOV-002`)

Este documento regulamenta a inspeção técnica do sistema legado (`/home/alexandrerangel/Projetos/financeiro-app`) e define os contratos operacionais da **Onda 1 de Agentes Auditores**.

---

## 1. Regras Invioláveis de Quarentena e Higiene (`GOV-AUD-001`)

1. **Somente-leitura absoluto no legado:** É proibido criar, editar, formatar ou remover qualquer arquivo, instalar pacotes, alterar configurações ou executar migrations/scripts destrutivos dentro de `/home/alexandrerangel/Projetos/financeiro-app`.
2. **Proibição de acesso a segredos e dados reais:** É proibido abrir, ler ou transcrever arquivos `.env`, `.env.*`, chaves privadas, tokens, credenciais ou dumps contendo dados financeiros/pessoais reais. Também devem ser ignorados diretórios gerados (`node_modules/`, `.next/`, `dist/`, `build/`, `.git/`).
3. **Isolamento não-normativo:** Todos os relatórios gerados pela auditoria pertencem a `docs/legacy-audit/`, devem conter `normative: false` e `status: draft` (até revisão humana) no cabeçalho YAML e usar IDs com prefixo `AUD-*`. Nenhum relatório de auditoria constitui especificação do Canário 1.0.
4. **Separação entre fato e prescrição:** Os auditores registram **fatos observados, regras existentes e causas técnicas comprovadas**. É proibido aos auditores decidir a arquitetura, stack ou escopo do Canário 1.0.

---

## 2. Classificação Epistêmica de Evidências (`GOV-AUD-002`)

Cada descoberta relevante (`AUD-DOM-*`, `AUD-UX-*`, `AUD-TEC-*`, `AUD-DB-*`) deve citar o caminho relativo do arquivo/símbolo onde foi verificada no legado (sem copiar blocos longos de código antigo) e declarar um dos quatro graus de confirmação:

* `confirmed` — Evidência direta e inequívoca em código-fonte ou definição SQL/migration.
* `probable` — Indício parcial sem comprovação ponta a ponta no repositório local.
* `contradictory` — Duas ou mais partes do código/banco implementam comportamentos ou regras conflitantes.
* `incomplete` — Estrutura parcial, fluxo interrompido ou funcionalidade visivelmente quebrada/inacabada.

---

## 3. Topologia da Onda 1 (3 Auditores Coesos + Síntese)

| `role_id` | Skill (`.agents/skills/`) | Escopo de Investigação | Único Arquivo de Saída (`write_scope`) |
| :--- | :--- | :--- | :--- |
| `AGT-AUD-001` | `legacy-auditor-product-domain` | Inventário funcional, perfis, entidades e regras de negócio explícitas/implícitas/contraditórias. | `docs/legacy-audit/01-product-and-domain.md` (`AUD-001`) |
| `AGT-AUD-002` | `legacy-auditor-ux-ui` | Arquitetura de navegação, atritos e excesso de passos nas jornadas, estados de UI ausentes e dívida visual/componentes. | `docs/legacy-audit/02-ux-and-interface.md` (`AUD-002`) |
| `AGT-AUD-003` | `legacy-auditor-tech-data` | Stack real, acoplamento, schema SQL/RLS/índices (incluindo *schema drift*) e causa-raiz ponta a ponta da lentidão (código ↔ banco) e fragilidade. | `docs/legacy-audit/03-architecture-and-database.md` (`AUD-003`) |

Após a conclusão dos três relatórios acima, o agente coordenador da sessão de auditoria consolida **sem ler o código legado bruto** o documento `docs/legacy-audit/04-audit-synthesis.md` (`AUD-004`), cruzando correlações (ex.: lentidão de banco ↔ travamento de UX; regras contraditórias) e listando as decisões de triagem para o decisor humano.

---

## 4. Procedimento de Execução Paralela sem Colisão (`GOV-AUD-003`)

Para executar a Onda 1 a partir de uma conversa coordenadora dedicada:

1. **Preparação da branch pelo coordenador:** A conversa coordenadora cria/ativa a branch `audit/legacy-diagnosis` a partir de `main` no repositório `/home/alexandrerangel/Projetos/canario`.
2. **Despacho paralelo seguro:** Os três subagentes (`AGT-AUD-001`, `AGT-AUD-002`, `AGT-AUD-003`) são acionados em paralelo (`Workspace: "inherit"`). **Regra anti-colisão:** nenhum dos três subagentes deve executar comandos `git` nem editar `docs/INDEX.md`; cada um escreve exclusivamente seu próprio arquivo de saída.
3. **Consolidação e registro na branch:** Após o retorno dos três subagentes, o coordenador:
   - verifica se `AUD-001`, `AUD-002` e `AUD-003` seguem o cabeçalho YAML (`GOV-DOC-002`) com `normative: false`;
   - redige `docs/legacy-audit/04-audit-synthesis.md` (`AUD-004`);
   - registra os quatro documentos em `docs/INDEX.md`;
   - realiza o commit(s) em **Português** na branch `audit/legacy-diagnosis` (**sem** fazer merge em `main`, aguardando revisão e aprovação humana).

### *Context Packages* Padrão da Onda 1

```yaml
# Pacote 1
task_id: AUD-TASK-001
role: AGT-AUD-001 (legacy-auditor-product-domain)
branch: audit/legacy-diagnosis
objective: Mapear inventário funcional, entidades e regras de negócio (incluindo contradições e lacunas) do legado.
inputs: [AGENTS.md, GOV-002, /home/alexandrerangel/Projetos/financeiro-app]
write_scope: [docs/legacy-audit/01-product-and-domain.md]
acceptance_criteria:
  - Cabeçalho YAML válido (doc_id: AUD-001, status: draft, normative: false)
  - Itens identificados com AUD-DOM-NNN, caminho da evidência e classificação epistêmica
  - Nenhum segredo (.env) lido e nenhum arquivo do legado modificado

# Pacote 2
task_id: AUD-TASK-002
role: AGT-AUD-002 (legacy-auditor-ux-ui)
branch: audit/legacy-diagnosis
objective: Diagnosticar causas concretas de má usabilidade, fricção de fluxos, falta de estados e inconsistência visual do legado.
inputs: [AGENTS.md, GOV-002, /home/alexandrerangel/Projetos/financeiro-app]
write_scope: [docs/legacy-audit/02-ux-and-interface.md]
acceptance_criteria:
  - Cabeçalho YAML válido (doc_id: AUD-002, status: draft, normative: false)
  - Itens identificados com AUD-UX-NNN, caminho da evidência e classificação epistêmica
  - Cobertura de navegação, passos nas tarefas frequentes, estados de feedback, dívida visual e responsividade/acessibilidade

# Pacote 3
task_id: AUD-TASK-003
role: AGT-AUD-003 (legacy-auditor-tech-data)
branch: audit/legacy-diagnosis
objective: Diagnosticar arquitetura, acoplamento, modelagem/RLS/índices de banco e causas-raiz ponta a ponta da lentidão e regressões.
inputs: [AGENTS.md, GOV-002, /home/alexandrerangel/Projetos/financeiro-app]
write_scope: [docs/legacy-audit/03-architecture-and-database.md]
acceptance_criteria:
  - Cabeçalho YAML válido (doc_id: AUD-003, status: draft, normative: false)
  - Itens identificados com AUD-TEC-NNN e AUD-DB-NNN, caminho da evidência e classificação epistêmica
  - Verificação explícita de N+1, waterfalls, índices ausentes, RLS custoso, agregações em tempo real e eventual divergência código vs. migrations
```
