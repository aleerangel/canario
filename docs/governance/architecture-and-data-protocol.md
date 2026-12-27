---
doc_id: GOV-005
title: Protocolo de Arquitetura de Software, Dados, Stack e Papel AGT-ARC-001
status: approved
normative: true
owner_scope: governance
depends_on:
  - GOV-001
  - ADR-001
  - ADR-002
  - PRD-001
  - PRD-002
  - PRD-003
  - PRD-004
  - DS-001
  - UX-001
  - UX-002
  - DS-002
  - AUD-003
  - AUD-004
last_updated: 2026-12-27
---

# Protocolo de Arquitetura de Software, Dados e Stack (`GOV-005`)

Este documento estrutura a execução do **Bloco 4 — Arquitetura de Software, Dados e Stack Tecnológica** e especifica o terceiro e último especialista da **Onda 2**: `AGT-ARC-001` (*Software & Data Architect*).

---

## 1. Premissas-Semente e Restrições Aprovadas (`GOV-ARC-001`)

As decisões abaixo já estão aprovadas pelo decisor humano e são **vinculantes** para a avaliação de alternativas no Bloco 4 (não reabrir sem solicitação explícita):

1. **Orçamento mensal estrito de custo zero (R\$ 0 / US\$ 0 por mês):**
   - Toda a arquitetura — hospedagem web/API, banco de dados, autenticação Google OAuth, agendamento (*cron* de notificações/CDI) e entrega de Web Push — deve operar integralmente em **planos gratuitos sustentáveis (*free tiers* reais)**, sem depender de créditos promocionais temporários.
   - A seleção de provedores deve avaliar explicitamente limites reais de armazenamento, banda, *cold starts*, conexões e políticas de pausa por inatividade (ex.: bancos gratuitos que pausam após dias sem tráfego).
2. **Requisitos de produto, domínio e confiabilidade herdados (`PRD-001`–`004`):**
   - **Single-user** com **Google OAuth** (`REQ-001`), fuso `America/Sao_Paulo`, precisão monetária exata em **centavos inteiros** (`BR-001`), proteção de **idempotência** (`BR-012`) e **transações atômicas** para todas as operações compostas (`NFR-REL-001`);
   - **Desempenho mensurável (`NFR-PERF-001/002`):** navegação `p95 ≤ 500 ms`, LCP `≤ 800 ms` (Desktop) / `≤ 1,5 s` (mobile 4G), mutações `p95 ≤ 400 ms`, feedback visual `≤ 50 ms`, proibição estrita de escritas síncronas em leituras e de carregar histórico inteiro em memória;
   - **PWA Offline completo no `1.0-core` (`NFR-PLAT-001/002`):** leitura offline em cache + escrita offline em fila local persistente com sincronização idempotente e detecção explícita de conflitos, **respeitando os limites reais do iOS Safari PWA** (ausência de *Background Sync API* nativa e políticas de persistência/evicção de armazenamento);
   - **Web Push confiável com app fechado (`NFR-PLAT-003`):** Desktop e iOS 16.4+ PWA + disparo agendado seguro (zero segredos hardcoded) + consulta assíncrona/cacheada da taxa CDI com fallback (`NFR-REL-002`);
   - **Independência total do legado no MVP (`NFR-MIG-001`):** modelagem limpa do zero (ETL fica estritamente pós-MVP).
3. **Respeito integral ao Design System e à UX (`DS-001`, `UX-001`, `UX-002`, `DS-002`):**
   - A stack de front-end deve permitir replicação limpa e fiel das **Referências Visuais Aprovadas** (`docs/design/prototypes/`), dos tokens semânticos (`DS-001`), das rotas canônicas únicas (`UX-IA-001`), dos 6 estados transversais (`UX-SCR-000`) e dos requisitos de acessibilidade WCAG 2.1 AA (`DS-A11Y-001`), sem duplicação Desktop/Mobile.

---

## 2. Método: 4 Movimentos com Evidência Técnica (`GOV-ARC-002`)

`AGT-ARC-001` conduz o Bloco 4 na branch isolada `arch/architecture-and-data` em **quatro movimentos iterativos**, sempre apresentando **alternativas genuinamente viáveis** (nunca opções "espantalho") e seus trade-offs reais antes de congelar decisões:

1. **Movimento 1 — Stack, Hospedagem (US\$ 0/mês), Banco e Estratégia Offline/Push (`ADR-003+`):**
   - Pesquisar limites atualizados dos *free tiers* e restrições atuais do iOS Safari PWA (`search_web`);
   - Discutir e decidir com o decisor humano as escolhas de alto custo de reversão (stack full-stack, banco de dados + hospedagem, estratégia real de offline/sincronização para iOS PWA, estratégia de Web Push + *cron* de notificações/CDI) e registrá-las em ADRs enxutos em `docs/decisions/`.
2. **Movimento 2 — Arquitetura de Software, Módulos e Fronteiras (`ARC-001` / `MOD-*`):**
   - Definir a decomposição modular alinhada ao domínio (`PRD-002`) e às rotas (`UX-IA-001`), isolando UI/Design System, regras de domínio puras e infraestrutura;
   - Especificar a estratégia de leitura rápida (agregações/projeções sem N+1), a arquitetura da fila offline + reconciliação idempotente, o pipeline de Web Push e o job assíncrono de CDI/notificações.
3. **Movimento 3 — Modelagem Canônica de Dados, Atomicidade e Desempenho (`DB-001`):**
   - Projetar o esquema relacional limpo (sem codificação de conceitos em texto livre `notes`, eliminando `AUD-SYN-003`), tipos inteiros para centavos, chaves de idempotência, isolamento estrito do titular na camada de servidor/banco, transações atômicas para todas as mutações compostas e estratégia de índices SARGable que sustente `p95 ≤ 500 ms` mesmo com anos de histórico.
4. **Movimento 4 — Contratos Públicos, Erros Estruturados e Fronteira com o Design System (`CTR-001`):**
   - Especificar os contratos tipados de consulta e comando (incluindo *Livre para gastar* 60 dias, agregações do Painel com **Entradas e Despesas por Categoria**, ações em lote, *Caixinha de Contas* e Comercial), o protocolo de erros estruturados (`UX-SCR-000`), o contrato da fila offline e a estratégia limpa de implementação dos tokens/componentes de `DS-001`/`DS-002` na stack escolhida.

> **Evidência empírica quando necessário:** Diante de qualquer incerteza crítica de desempenho, compatibilidade iOS PWA ou limite de plano gratuito, `AGT-ARC-001` deve validar com documentação oficial atualizada (`search_web`) ou prova técnica pontual descartável fora do repositório antes de congelar o ADR.

---

## 3. Artefatos Modulares de Saída e *Exit Gate* do Bloco 4 (`GOV-ARC-003`)

`AGT-ARC-001` produz ADRs seletivos em `docs/decisions/` e três documentos modulares (~150–300 linhas cada) em `docs/architecture/` na branch `arch/architecture-and-data`:

| `doc_id` | Caminho | Conteúdo Obrigatório |
| :--- | :--- | :--- |
| `ADR-003+` | `docs/decisions/ADR-00N-<slug>.md` | Decisões estruturais imutáveis (stack, hospedagem/banco custo zero, arquitetura offline iOS PWA, Web Push/cron). |
| `ARC-001` | `docs/architecture/01-system-architecture-and-modules.md` | Visão macro, decomposição modular (`MOD-*`), fronteiras UI/Domínio/Infra, fila offline/sync, Web Push e jobs assíncronos. |
| `DB-001` | `docs/architecture/02-data-model-and-performance.md` | Modelagem canônica de dados (`DB-*`), centavos inteiros, atomicidade, isolamento no banco, índices SARGable e garantias de `p95 ≤ 500 ms`. |
| `CTR-001` | `docs/architecture/03-contracts-and-interfaces.md` | Contratos públicos de leitura/escrita (`CTR-*`), idempotência (`BR-012`), erros estruturados (`UX-SCR-000`) e integração limpa com `DS-001`/`DS-002`. |

### *Exit Gate* do Bloco 4 (para liberação do Bloco 5 — Processo, Qualidade e Agentes de Construção)

1. Todos os ADRs estruturais (`ADR-003+`) e `ARC-001`, `DB-001` e `CTR-001` aprovados pelo decisor humano (`status: approved`), catalogados em `docs/INDEX.md` (atualizando Bloco 4 para `completed`), validados por `python3 scripts/validate-docs.py --strict-approved` e auditados pelo subagente `doc-guardian` (`AGT-GOV-001`).
2. Viabilidade técnica e operacional comprovada dentro do teto de **R\$ 0 / US\$ 0 por mês**, cobrindo 100% de `REQ-001`–`016`, `BR-001`–`013`, `NFR-PERF-001/002`, `NFR-PLAT-001/002/003`, `NFR-REL-001/002` e as especificações de `DS-001`, `UX-001`, `UX-002` e `DS-002`.
3. Eliminação estrutural comprovada das causas-raiz de lentidão, acoplamento e corrupção de saldo catalogadas como referência negativa em `AUD-003`/`AUD-004`, **sem** implementação antecipada de código de produto no repositório.
