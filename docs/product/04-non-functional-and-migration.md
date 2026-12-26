---
doc_id: PRD-004
title: Requisitos Não Funcionais, Dispositivos e Política de Migração — Canário 1.0
status: draft
normative: true
owner_scope: product
depends_on:
  - GOV-001
  - GOV-003
  - PRD-001
  - PRD-002
  - PRD-003
  - AUD-001
  - AUD-004
last_updated: 2026-12-23
---

# Requisitos Não Funcionais, Dispositivos e Política de Migração (`PRD-004`)

> **Estado do documento:** Rascunho incremental (`draft`) consolidando as metas mensuráveis e a política de migração do Movimento 4 de [`GOV-003`](../governance/requirements-engineering-protocol.md).

---

## 1. Desempenho, Fluidez e Proteção Operacional (`NFR-PERF-*`)

### `NFR-PERF-001` — Metas Mensuráveis de Velocidade de Carregamento
Para eliminar definitivamente a lentidão observada no legado (`AUD-SYN-001`), o Canário 1.0 deve cumprir os seguintes limitantes mensuráveis (mesmo com múltiplos anos de histórico financeiro):
- **Navegação entre telas principais** (Dashboard, Extrato, Contas/Caixinhas, Cartões, Comercial): **p95 ≤ 500 ms** em rede banda larga/4G (com transição visual imediata / estado de carregamento exibido em **≤ 100 ms**, sem congelar a tela anterior);
- **Primeira carga do aplicativo (LCP):** **≤ 800 ms** em Desktop/Wi-Fi e **≤ 1,5 s** em mobile 4G;
- **Mutações financeiras críticas** (criar/editar lançamento, quitar despesa, reservar em caixinha, transferir, registrar/editar venda ou amortização): **p95 ≤ 400 ms** em rede normal;
- **Proibição de sobrecarga de consulta:** leituras de tela não podem disparar escritas síncronas em massa (ex.: sincronização N+1 de recorrências bloqueando a renderização) nem baixar históricos inteiros sem agregação/paginação.

### `NFR-PERF-002` — Feedback Visual Instantâneo e Bloqueio Estrito de Duplo Toque
- Toda ação acionada pelo usuário (especialmente botões de criação, quitação, transferência, reserva e venda) deve exibir **feedback visual imediato em ≤ 50 ms** indicando claramente que o comando já foi recebido e está em processamento;
- Enquanto a operação estiver em andamento, o controle deve **bloquear novos cliques/toques** no cliente;
- Complementarmente, o servidor deve aplicar proteção de **idempotência (`BR-012`)**, garantindo **0% de duplicidade acidental** mesmo sob rede instável ou múltiplos toques rápidos.

---

## 2. Plataforma, Dispositivos, PWA e Modo Offline (`NFR-PLAT-*`)

### `NFR-PLAT-001` — Web Responsivo + PWA Prioritário para iPhone (iOS) e Desktop
- Distribuição exclusivamente **Web + PWA instalável** (sem dependência de publicação na App Store);
- **Dispositivos prioritários:** **iPhone (iOS Safari instalado na Tela de Início como PWA)** e **Desktop**, com adaptação limpa em tablets;
- **Fluxo único responsivo:** todas as rotas, capacidades e validações devem ser idênticas entre mobile e desktop (eliminando árvores/modais duplicados como `AUD-SYN-002`), com URL própria navegável para cada área e respeito a *safe areas* do iOS.

### `NFR-PLAT-002` — Suporte a Uso Offline (PWA)
- **Leitura offline:** o PWA deve permitir consultar o último estado sincronizado (saldos, Livre para Gastar, extrato recente, caixinhas e faturas) quando estiver sem conexão, sinalizando claramente ao usuário que está em modo offline;
- **Escrita offline (condicionada à segurança de integridade no Bloco 4):** o Bloco 4 (Arquitetura) avaliará e especificará a viabilidade técnica segura de enfileirar lançamentos simples offline com sincronização idempotente ao reconectar, respeitando as limitações do iOS Safari e sem jamais corromper saldos ou gerar duplicidades.

### `NFR-PLAT-003` — Web Push Confiável com App Fechado
- Suporte a **Web Push** funcional com o aplicativo fechado em Desktop e em **iPhone (iOS 16.4+ via PWA instalado na Tela de Início)**, com fluxo claro de permissão, gestão de inscrições por dispositivo e limpeza automática de endpoints expirados.

---

## 3. Usabilidade, Acessibilidade e Confiabilidade (`NFR-UX-*`, `NFR-REL-*`)

### `NFR-UX-001` — Acessibilidade Básica e Legibilidade
- Conformidade mínima com **WCAG 2.1 AA** para contraste de textos e números (inclusive sob luz externa em uso mobile, eliminando textos microscópicos de baixo contraste como `AUD-UX-027`);
- Associação semântica correta de todos os rótulos a campos de formulário, navegação por teclado com indicador visível (`focus-visible`) e fechamento seguro de diálogos via `Escape` sem disparar ações destrutivas (eliminando `AUD-UX-018` e `AUD-UX-023`–`025`);
- **Sem modo de privacidade (ocultar valores):** removido intencionalmente para reduzir ruído visual.

### `NFR-REL-001` — Atomicidade, Consistência e Segurança
- Toda operação composta (transferência entre contas, quitação com consumo de reserva de caixinha, edição/exclusão de venda, amortização de fiado, pagamento parcial de fatura) deve executar em **transação atômica**;
- Isolamento estrito ao titular autenticado na camada de servidor/banco (nenhuma regra de acesso pode depender apenas de ocultação na UI);
- Proibição absoluta de segredos, chaves VAPID ou tokens hardcoded no código-fonte (eliminando `AUD-DOM-043`);
- Precisão monetária exata e fuso horário `America/Sao_Paulo` em 100% das camadas (`BR-001`).

### `NFR-REL-002` — Resiliência na Consulta da Taxa CDI
- A atualização da taxa CDI oficial vigente deve ocorrer de forma assíncrona/cacheada, nunca bloqueando o carregamento das telas e mantendo fallback automático para a última taxa válida em caso de indisponibilidade externa (`BR-009`).

---

## 4. Política de Migração dos Dados Reais do Legado (`NFR-MIG-*`)

### `NFR-MIG-001` — Independência de Design no MVP e Migração Pós-MVP
Por decisão explícita do decisor humano:
1. **O Canário 1.0 é especificado, arquitetado e entregue de forma 100% independente do esquema do legado** (sem adaptações estruturais no modelo do 1.0 para acomodar dívidas do banco antigo);
2. **O detalhamento executável e a execução da migração dos dados reais ocorrerão somente após a entrega do MVP**, como preparação para os testes reais e virada de uso (*cutover*).

### `NFR-MIG-002` — Diretrizes Obrigatórias para a Etapa de Migração Pós-MVP
Quando a etapa de migração pós-MVP for iniciada, o roteiro ETL deverá respeitar:
- **Transformação para o modelo canônico:** os dados legados serão limpos e adaptados ao esquema do Canário 1.0 (convertendo tags textuais em `notes` como `[Transferência]` e `[Ajuste de Saldo]` para `kind` estruturado e `transfer_group_id`, removendo categorias/tags hardcoded de barbearia);
- **Segurança e auditabilidade:** backup integral prévio do banco legado, execução idempotente (reexecutável sem duplicar registros) e reconciliação automática de saldos por conta antes da virada;
- **Destino dos conjuntos de dados dos 14 módulos do legado (`AUD-001`):**
  - **Migrados com transformação para o modelo 1.0:** Contas e Caixinhas (`AUD-DOM-006`), Cartões e Faturas (`AUD-DOM-007`), Extrato de Transações (`AUD-DOM-008`), Recorrências (`AUD-DOM-009`), Categorias limpas (`AUD-DOM-010`), Catálogo básico sem estoque (`AUD-DOM-011`), Vendas/Atendimentos (`AUD-DOM-012`), Fiados/Amortizações (`AUD-DOM-013`), Clientes e Histórico (`AUD-DOM-014`);
  - **Recalculados / reconstruídos a partir dos dados migrados:** Dashboards (`AUD-DOM-005`), Retrospectiva Mensal (`AUD-DOM-016`), Notificações (`AUD-DOM-017`) e Configurações enxutas (`AUD-DOM-018`);
  - **Descartados na migração (módulos removidos no 1.0):** Clube de Assinaturas/Mensalidades (`AUD-DOM-015` — preservando no extrato apenas eventuais entradas já pagas históricas se aplicável no momento do ETL), controle de estoque/peças de serviço, radar de retorno/VIP, templates WhatsApp/chave Pix e presets de 7 segmentos.
