<div align="center">
  <img src="./public/favicon.svg" alt="Ícone oficial do Canário 1.0" width="88" height="88" />
  <h1>Canário 1.0</h1>
  <p><strong>Finanças pessoais de alta clareza com uma camada comercial enxuta — <em>dark-first</em>, PWA <em>offline-first</em> para iPhone e Desktop.</strong></p>

  <p>
    <a href="https://canario.aleerangel.workers.dev"><img src="https://img.shields.io/badge/Acessar_App-canario.aleerangel.workers.dev-2563EB?style=for-the-badge" alt="Acessar Canário 1.0 em produção" /></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/React_19-TypeScript-2563EB?style=flat-square&logo=react&logoColor=white" alt="React 19 e TypeScript" />
    <img src="https://img.shields.io/badge/Cloudflare_Workers-Hono_RPC-14161B?style=flat-square&logo=cloudflareworkers&logoColor=4C8DFF" alt="Cloudflare Workers e Hono RPC" />
    <img src="https://img.shields.io/badge/Neon_Postgres_SP-Drizzle_ORM-14161B?style=flat-square&logo=postgresql&logoColor=34D399" alt="Neon Postgres e Drizzle ORM" />
    <img src="https://img.shields.io/badge/PWA_Offline-iOS_Safari_%26_Desktop-14161B?style=flat-square" alt="PWA Offline iOS e Desktop" />
    <img src="https://img.shields.io/badge/WCAG_2.1_AA-Radix_UI-14161B?style=flat-square" alt="Acessibilidade WCAG 2.1 AA" />
  </p>

  <p>
    <a href="#o-produto">O Produto</a> ·
    <a href="#vitrine-mobile-pwa">Vitrine</a> ·
    <a href="#o-renascimento-do-canário">O Renascimento</a> ·
    <a href="#arquitetura--engenharia">Arquitetura</a> ·
    <a href="#como-este-software-é-evoluído">Engenharia &amp; Agentes</a> ·
    <a href="#mapa-da-documentação">Documentação</a>
  </p>
</div>

---

## O Produto

A maioria das ferramentas financeiras cai em um de dois extremos: ou são planilhas rígidas que exigem disciplina de contador, ou são aplicativos genéricos que mostram quanto há na conta hoje, mas falham na única pergunta que realmente importa no meio do mês:

> ***"Quanto eu posso gastar agora sem quebrar o próximo mês?"***

O **Canário 1.0** nasceu para responder essa pergunta em segundos — combinando a leveza de um aplicativo de finanças pessoais moderno com uma camada comercial enxuta para quem também presta serviços ou vende produtos, tudo em um único fluxo responsivo *single-user* autenticado via Google OAuth.

### Experiências que definem o Canário

- **Livre para Gastar & Confirmação do Dia** — Nada entra ou sai do caixa silenciosamente. Um card retrátil no topo do Painel destaca as entradas e saídas de hoje (e eventuais atrasadas) para confirmação em um toque. Logo abaixo, o indicador **Livre para Gastar** projeta a liquidez dos próximos 60 dias com curva contínua e ponto de vale mínimo, descontando dinheiro guardado em metas/reserva, fiados em aberto e compromissos futuros ainda não reservados — inclusive na virada de mês.
- **Caixinhas de Verdade (Contas, Metas & CDI)** — Separação clara entre dinheiro livre, *Caixinha de Contas* (onde você reserva parcial ou totalmente faturas e despesas futuras sem marcá-las como pagas) e *Caixinhas de Meta/Reserva* com projeção líquida automática em **% do CDI** (IR regressivo por prazo, média de aportes e cálculo de quanto guardar por mês até a data-alvo).
- **Carteira & *Wallet* de Cartões** — Controle completo de faturas, ciclos, parcelas, pagamentos parciais, estornos sem inflar receitas e reconciliação rápida (*Bater Saldo*). Os cartões ganham vida em uma *wallet* visual com 10 temas *dark-first* (*Obsidiana + Glow de Marca*).
- **Planejamento sem Ruído** — Recorrências com projeção de 60 dias e regras de distribuição automática sugeridas no recebimento (ex.: fatiar o salário entre Reserva de Emergência, Metas e Contas). **Tetos de Despesas** e **Metas de Aporte** vivem em seções estruturalmente separadas para que limite e conquista nunca se misturem visualmente.
- **Comercial Enxuto no Regime de Caixa** — Cadastro simples de catálogo e clientes, vendas à vista ou fiado com amortização parcial e um **Raio-X Comercial** limpo (faturamento, despesas, lucro líquido, ticket médio, evolução mensal e fiados em aberto) — sem a burocracia de um ERP.
- **No Tempo Certo & *Monthly Wrapped*** — Notificações **Web Push nativas** mesmo com o PWA fechado na Tela de Início do iPhone, acompanhadas de uma **Retrospectiva Mensal (*Wrapped*)** cujos números batem centavo por centavo com os painéis.

---

## Vitrine Mobile (PWA)

Identidade visual *dark-first* (**Obsidiana, Cobalto de Ação & Esmeralda de Dados** — [`DS-001`](./docs/design/01-visual-identity-and-tokens.md)) com separação cromática estrita: **Azul Cobalto** indica controles interativos e foco; **Verde Esmeralda** indica saúde de fluxo, entradas e metas. Todos os valores usam `tabular-nums` e contraste verificado em **WCAG 2.1 AA/AAA**.

<table>
  <tr>
    <td align="center" width="33%">
      <img src="./docs/assets/readme/mobile-dashboard.png" alt="Painel Principal no iPhone PWA com pendências do dia e card Livre para gastar" width="240" /><br />
      <strong>Painel &amp; Livre para Gastar</strong><br />
      <sub>Confirmação do dia e curva de liquidez de 60 dias</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/readme/mobile-wallet.png" alt="Tela Carteira no iPhone PWA com patrimônio total e evolução patrimonial" width="240" /><br />
      <strong>Carteira &amp; Patrimônio</strong><br />
      <sub>Decomposição por papel e evolução 6m/12m</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/readme/mobile-cards.png" alt="Wallet de cartões de crédito no iPhone PWA com temas Obsidiana e Glow" width="240" /><br />
      <strong>Wallet de Cartões</strong><br />
      <sub>Temas curados, limite e fatura detalhada</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="./docs/assets/readme/mobile-planning.png" alt="Tela Planejar no iPhone PWA com entradas recorrentes e despesas fixas" width="240" /><br />
      <strong>Planejar &amp; Recorrências</strong><br />
      <sub>Regras de distribuição e contas fixas</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/readme/mobile-commercial.png" alt="Tela Comercial no iPhone PWA com Raio-X, lucro líquido e fiados em aberto" width="240" /><br />
      <strong>Raio-X Comercial</strong><br />
      <sub>Regime de caixa, ticket médio e fiados</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/readme/mobile-wrapped.png" alt="Retrospectiva Mensal Wrapped no iPhone PWA com taxa de economia" width="240" /><br />
      <strong>Retrospectiva Mensal</strong><br />
      <sub>Taxa de economia e balanço em formato <em>Wrapped</em></sub>
    </td>
  </tr>
</table>

---

## O Renascimento do Canário

O Canário 1.0 não é um protótipo de fim de semana — é o resultado de uma **reconstrução disciplinada a partir de um sistema legado real em uso diário**.

Antes de escrever uma linha de código do 1.0, o sistema anterior passou por uma auditoria formal em modo estritamente somente-leitura ([`AUD-001`](./docs/legacy-audit/01-product-and-domain.md) a [`AUD-004`](./docs/legacy-audit/04-audit-synthesis.md)), revelando causas-raiz que explicavam a lentidão e a fragilidade do legado:

- **Explosão de consultas e travamento percebido:** o painel disparava dezenas de queries por carregamento, re-lendo tabelas inteiras em memória e executando escritas durante leituras, sem estados de carregamento ou erro.
- **Duplicação Desktop vs. Mobile:** árvores inteiras de componentes e formulários duplicados faziam a mesma operação obedecer a regras diferentes dependendo da tela.
- **Contradições contábeis:** conceitos estruturais (transferências, ajustes, escopo, pagamentos parciais) eram codificados em texto livre nas observações, fazendo o faturamento divergir entre telas e operações multi-etapa rodarem sem atomicidade.
- **Dívida visual e acessibilidade zerada:** modais artesanais sem semântica acessível, estilos hardcoded espalhados e risco real de perda de dados em exclusões destrutivas.

A decisão de engenharia foi clara: **reprojetar do zero com UX em primeiro lugar** (validando cada tela em [protótipos HTML/CSS interativos](./docs/design/prototypes/) antes da implementação), estabelecer uma única fórmula contábil canônica ([`PRD-002`](./docs/product/02-domain-and-business-rules.md)) e só então migrar os dados reais do legado via ETL para o modelo limpo — **nunca** contaminando o novo design com atalhos antigos.

---

## Arquitetura & Engenharia

O Canário 1.0 foi desenhado como um **monólito modular full-stack tipado de ponta a ponta**, com fronteiras rígidas entre UI, domínio puro e infraestrutura, operando na borda com baixa latência no Brasil.

```mermaid
flowchart LR
    PWA["PWA React 19 + TanStack<br/>IndexedDB Outbox &amp; Foreground Sync"]
    Worker["Cloudflare Workers<br/>Hono RPC · Auth OAuth · Web Push VAPID"]
    Cron["Cloudflare Cron Triggers<br/>Recorrências · CDI · Alertas Push"]
    DB[("Neon Postgres · São Paulo<br/>Drizzle ORM · BIGINT Centavos · ACID")]

    PWA <-->|"HTTPS · RPC Tipado + Idempotência"| Worker
    Worker <-->|"SQL SARGable + Transações ACID"| DB
    Cron -->|"Jobs Agendados"| Worker
    Worker -.->|"RFC 8291 Web Push"| PWA
```

### Decisões técnicas que sustentam o produto

- **Precisão Contábil & Integridade ACID ([`DB-001`](./docs/architecture/02-data-model-and-performance.md)):** todos os valores monetários são armazenados como inteiros em centavos (`BIGINT`, nunca `float`). Transferências, amortizações de fiado, reservas em caixinha e quitações em lote executam em transações atômicas, com chaves de idempotência para impedir lançamentos duplicados por clique repetido ou retentativa de rede.
- **Performance na Borda ([`ADR-003`](./docs/decisions/ADR-003-fullstack-pwa-stack.md), [`ADR-004`](./docs/decisions/ADR-004-zero-cost-hosting-and-database.md)):** API em **Hono RPC** rodando no **Cloudflare Workers** conectada ao **Neon Postgres em São Paulo**, com consultas SARGable sobre `paid_date` e agregações diretas no banco para respeitar o orçamento estrito de CPU da borda.
- **Offline Real no iOS Safari PWA ([`ADR-005`](./docs/decisions/ADR-005-ios-pwa-offline-sync.md)):** como o iOS Safari não suporta *Background Sync* tradicional, o Canário combina cache de leitura local com uma **Outbox Queue em IndexedDB** e **Foreground Sync idempotente** na reconexão — permitindo registrar despesas e vendas offline com resolução segura de conflitos.
- **Web Push Nativo sem SDK Pesado ([`ADR-006`](./docs/decisions/ADR-006-web-push-and-cron.md)):** assinatura VAPID e criptografia de payload (RFC 8291) implementadas diretamente sobre a **Web Crypto API nativa** do Workers, disparadas por **Cloudflare Cron Triggers**.
- **Design System Acessível & Anti-Erro ([`DS-002`](./docs/design/04-component-catalog-and-states.md)):** construído com **Tailwind CSS v4** e primitivos **Radix UI** (foco visível, teclado, `Escape`, contraste WCAG 2.1 AA), `MoneyInput` dedicado e botões destrutivos com confirmação **clique/toque longo (*hold-to-delete*)** para eliminar exclusões acidentais.

---

## Como este Software é Evoluído

Mais do que o código entregue, este repositório documenta um **sistema operacional de engenharia** onde especificações, decisões arquiteturais, mudanças e agentes de IA trabalham sob regras verificáveis no Git.

### 1. Engenharia Orientada a Especificações no Git
O repositório `main` é a única fonte oficial da verdade ([`AGENTS.md`](./AGENTS.md)). Toda capacidade do produto nasce de artefatos canônicos versionados com metadados YAML, IDs planos estáveis (`PRD-*`, `BR-*`, `REQ-*`, `DS-*`, `UX-*`, `ADR-*`, `DB-*`, `CTR-*`) e grafo de dependências validado automaticamente por [`scripts/validate-docs.py`](./scripts/validate-docs.py).

### 2. Governança Multi-Agentes com Escopo Isolado
As instruções operacionais dos papéis especializados vivem versionadas em [`.agents/skills/`](./.agents/skills/) ([`ADR-002`](./docs/decisions/ADR-002-progressive-multi-agent-model.md)), cada uma com `read_scope` e `write_scope` explícitos:

- **Descoberta & Especificação:** `legacy-auditor-*`, `product-requirements-engineer`, `product-designer`, `software-architect`.
- **Construção por Fatia Vertical:** `design-system-engineer`, `backend-domain-engineer`, `frontend-pwa-engineer` e `qa-and-ui-auditor` (isolado para auditar WCAG, offline e fidelidade visual), coordenados pelo `slice-orchestrator`.
- **Governança & Manutenção Pós-MVP:** `engineering-governance-lead`, `doc-guardian` e `change-analyst`.

### 3. Gerência de Mudanças Formal (`GOV-SCM-001`)
Toda correção ou evolução pós-MVP passa por um ciclo formal em [`docs/changes/`](./docs/changes/) (`CR-NNN`, [`GOV-006`](./docs/governance/development-and-quality-process.md)):
1. **Diagnóstico somente-leitura (`proposed`):** o `change-analyst` investiga causa-raiz, impacto e riscos no código real e nas specs — e para obrigatoriamente antes de tocar em qualquer código.
2. **Aprovação humana (`approved`):** nenhuma linha em `src/` ou `drizzle/` é alterada sem aprovação explícita.
3. **Atualização normativa (quando aplicável):** mudanças de comportamento ou arquitetura atualizam specs/ADRs antes da implementação.
4. **Implementação controlada + testes de regressão** em branch curta.
5. **Verificação independente (`verified`)** com QA e CI verdes no PR para `main`.

### 4. CI em 4 Portões + Deploy Contínuo
Todo Pull Request e push nas branches de trabalho passa por [`.github/workflows/ci.yml`](./.github/workflows/ci.yml):
1. **Documentação, Tipagem e Fronteiras:** `validate-docs.py --strict-approved`, `tsc --noEmit` e `eslint`.
2. **Testes Unitários e Componentes:** domínio contábil (`vitest`) e componentes acessíveis (`@testing-library/react`).
3. **Integração PostgreSQL 16 ACID:** migrations Drizzle aplicadas do zero em Postgres real + suíte de integração transacional.
4. **Build PWA + Worker e E2E:** compilação de produção e testes end-to-end **Playwright** (iPhone 390px e Desktop) com auditoria automática **`axe-core`**.

Com os 4 portões verdes na `main`, [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) aplica automaticamente as migrations no Neon Postgres, compila o bundle e publica em [`canario.aleerangel.workers.dev`](https://canario.aleerangel.workers.dev).

---

## Mapa da Documentação

| Ponto de Entrada | Arquivo | O que você encontra |
| :--- | :--- | :--- |
| **Índice Mestre & Estado Vivo** | [`docs/INDEX.md`](./docs/INDEX.md) | Roteamento de todos os documentos canônicos, estado dos blocos e registro de IDs. |
| **Constituição de Agentes** | [`AGENTS.md`](./AGENTS.md) | Regras universais, validade normativa e protocolo de parada obrigatória. |
| **Visão & Regras Contábeis** | [`docs/product/01-vision-and-scope.md`](./docs/product/01-vision-and-scope.md) · [`02-domain-and-business-rules.md`](./docs/product/02-domain-and-business-rules.md) | Escopo do produto, narrativas de uso e fórmulas contábeis canônicas (`BR-*`). |
| **Identidade Visual & UX** | [`docs/design/01-visual-identity-and-tokens.md`](./docs/design/01-visual-identity-and-tokens.md) · [`prototypes/`](./docs/design/prototypes/) | Tokens *dark-first*, princípios de UX e protótipos HTML/CSS validados. |
| **Arquitetura & Decisões** | [`docs/architecture/01-system-architecture-and-modules.md`](./docs/architecture/01-system-architecture-and-modules.md) · [`docs/decisions/`](./docs/decisions/) | Topologia, módulos, modelagem ACID, contratos e ADRs aprovados. |
| **Processo, CI & Mudanças** | [`docs/governance/development-and-quality-process.md`](./docs/governance/development-and-quality-process.md) · [`docs/changes/`](./docs/changes/) | Pirâmide de testes, 4 portões do CI e histórico de `CR-NNN` (`GOV-SCM-001`). |

---

## Licença

Copyright © 2026 **Alexandre Rangel (`@aleerangel`)** — **Todos os direitos reservados** ([`LICENSE`](./LICENSE)). Este repositório é público exclusivamente para leitura e avaliação técnica como portfólio; cópia, modificação, redistribuição ou uso comercial não são permitidos sem autorização expressa.

---

<sub><strong>Manutenção deste README:</strong> este documento é mantido intencionalmente atemporal (sem contadores manuais nem duplicação do estado vivo de <a href="./docs/INDEX.md"><code>docs/INDEX.md</code></a>). Sua aderência ao produto real é verificada pelo papel <a href="./.agents/skills/doc-guardian/SKILL.md"><code>doc-guardian</code> (<code>AGT-GOV-001</code>)</a> sempre que houver evoluções de produto, UX ou arquitetura (CRs Nível 2 e 3).</sub>
