---
doc_id: UX-001
title: Arquitetura da Informação, Navegação Única e Jornadas — Canário 1.0
status: approved
normative: true
owner_scope: design
depends_on:
  - GOV-001
  - GOV-004
  - PRD-001
  - PRD-002
  - PRD-003
  - PRD-004
  - DS-001
  - AUD-002
last_updated: 2026-12-29
---

# Arquitetura da Informação, Navegação Única e Jornadas (`UX-001`)

> **Estado do documento:** Especificação normativa aprovada (`approved`) consolidando o **Movimento 2** de [`GOV-004`](../governance/ux-and-design-system-protocol.md) após validação final do decisor humano sobre as 3 pautas herdadas do Bloco 2, o mapa único de URLs e as jornadas críticas.

---

## 1. Mapa Único de Rotas e URLs (`UX-IA-001`)

Para eliminar 100% das divergências entre Mobile e Desktop observadas no legado (`AUD-UX-001` a `007`), **toda área funcional do Canário 1.0 possui URL própria e nomenclatura idêntica** em Mobile iOS PWA e Desktop (`NFR-PLAT-001`). É proibido acoplar abas principais a estado local sem alteração de URL.

| Rota Canônica | Nome Oficial | Superfície Mobile (iOS PWA) | Superfície Desktop (Sidebar) | Requisitos Cobertos |
| :--- | :--- | :--- | :--- | :--- |
| `/painel` | **Painel** | Aba 1 (Barra Inferior) | Grupo *Finanças* (Item 1) | `REQ-003`, `REQ-004`, `REQ-016` |
| `/extrato` | **Extrato** | Aba 2 (Barra Inferior) | Grupo *Finanças* (Item 2) | `REQ-009` |
| `/carteira` | **Carteira** | Aba 3 (Barra Inferior) | Grupo *Finanças* (Item 3) | `REQ-005`, `REQ-006`, `REQ-007`, `REQ-015` |
| `/carteira/cartoes` | **Cartões** | Sub-aba de *Carteira* + toque na *Wallet* do Painel | Grupo *Finanças* (Item 4) | `REQ-003`, `REQ-008` |
| `/planejar` | **Planejar** | Aba 4 (Barra Inferior) | Grupo *Finanças* (Item 5) | `REQ-010`, `REQ-011` |
| `/comercial` | **Comercial** | Atalho **`Vendas`** (ícone loja) no Cabeçalho Mobile | Grupo *Comercial* (Raio-X) | `REQ-013` |
| `/comercial/vendas` | **Vendas & Fiados** | Sub-aba de *Comercial* | Grupo *Comercial* | `REQ-012` |
| `/comercial/clientes` | **Clientes** | Sub-aba de *Comercial* | Grupo *Comercial* | `REQ-012` |
| `/comercial/catalogo` | **Catálogo** | Sub-aba de *Comercial* | Grupo *Comercial* | `REQ-012` |
| `/retrospectiva` | **Retrospectiva** | Pílula no Cabeçalho do Painel *(apenas em meses anteriores fechados)* | Pílula no Cabeçalho *(apenas em meses anteriores fechados)* | `REQ-013` |
| `/notificacoes` | **Notificações** | Ícone sino global no Cabeçalho | Ícone sino global no Cabeçalho | `REQ-014` |
| `/configuracoes` | **Configurações** | Ícone/perfil no Cabeçalho | Rodapé da Sidebar (único local) | `REQ-001`, `REQ-002` |
| `/entrar` | **Entrar** | Tela pública dedicada (Google OAuth) | Tela pública dedicada (Google OAuth) | `REQ-001` |

### Regras Estruturais de Navegação (`UX-IA-002`)
1. **Barra Inferior Mobile (`390px`):** Fixa em 4 abas + botão central `+`: **`Painel` · `Extrato` · `[+]` · `Carteira` · `Planejar`**, com `env(safe-area-inset-bottom)` (`DS-TOK-007`).
2. **Sidebar Desktop (`≥ 1024px`):** Largura fixa `232px`, compacta (altura total `≤ 680px` com modo comercial ativo, cabendo inteira em notebooks `768px` sem rolagem interna — eliminando `AUD-UX-012`). Controle de perfil/sair aparece **exclusivamente** no rodapé da sidebar no Desktop (eliminando `AUD-UX-005`).
3. **Tablets (`768px–1023px`):** Adotam navegação colapsável ou barra inferior responsiva para evitar a zona apertada observada em `AUD-UX-026`.
4. **Camada Comercial Condicional:** Quando o modo comercial estiver desativado em `/configuracoes`, o atalho de cabeçalho e o grupo *Comercial* da Sidebar desaparecem sem alterar a posição das 4 abas inferiores mobile.
5. **Parâmetros de URL Consistentes:** Atalhos entre módulos (ex.: ficha do cliente → nova venda) usam estritamente `camelCase` padronizado (`/comercial/vendas?clientId=<id>&action=new`, eliminando `AUD-UX-004`).

---

## 2. Fechamento das Pautas Herdadas do Bloco 2 (`UX-IA-003`)

1. **Escopo do Filtro no Painel (`Todos | Pessoal | Comercial`):**
   - **Blocos Globais da Carteira (não mudam ao filtrar escopo):** *Card Retrátil do Dia* (`REQ-016`), indicador *Livre para gastar* (`REQ-004`, `BR-005`) e *Wallet de Cartões* (`REQ-003`, `BR-013`).
   - **Blocos Filtrados por Escopo (reagem imediatamente ao seletor):** *Resumo Mensal Consolidado vs. Previsto*, *Taxa de Economia*, *Tetos de Despesas*, *Meta de Aporte*, *Evolução Mensal (6/12m)* e *Radar de Próximos Vencimentos*.
   - **Clareza estrutural:** O seletor `Todos | Pessoal | Comercial` posiciona-se **abaixo** do *Livre para gastar*, ancorando visualmente o início exato da zona filtrável (e na coluna direita do Desktop, a *Wallet* exibe rótulo neutro `Próx. vencimento` desvinculado do filtro).
2. **Catálogo Exato do Atalho Global `+` (Ações Rápidas):**
   - Abre uma folha rápida (*bottom sheet* no Mobile / *popover* no Desktop) com **exatamente 4 ações enxutas**:
     1. **Despesa** (abre o fluxo único de lançamento no modo `expense` — conta ou cartão, à vista/parcelada);
     2. **Entrada** (abre o fluxo único de lançamento no modo `income`);
     3. **Transferência / Caixinha** (abre o fluxo atômico entre contas/caixinhas `BR-003`);
     4. **Nova Venda** *(visível somente se modo comercial ativo; abre o fluxo único simplificado de venda à vista/fiado `REQ-012`)*.
   - **Estorno / Reembolso (`refund`):** acessível diretamente como tipo selecionável dentro do fluxo único de lançamento (e via ação contextual dentro de uma fatura ou transação), mantendo o menu `+` enxuto e ágil.
3. **Seleção Múltipla / Ações em Lote no Radar de Vencimentos (`REQ-009`):**
   - **Aprovado:** Tanto o **Extrato (`/extrato`)** quanto o **Radar de Próximos Vencimentos** (no Painel) oferecem modo de seleção múltipla para **Quitar em lote** ou **Reservar em Caixinha de Contas em lote**, executando atomicamente com chave de idempotência (`BR-012`).

---

## 3. Jornadas Críticas de Baixo Atrito (`UX-FLOW-*`)

Todas as jornadas respeitam os **6 princípios de UX/UI (`DS-PRIN-001`)** e eliminam qualquer duplicação entre Mobile e Desktop (`AUD-UX-008`, `009`, `010`):

### `UX-FLOW-001` — Confirmação do Dia e Distribuição Inteligente de Salário (`PRD-001` Narrativa 1)
1. Usuário abre `/painel` → vê no topo o card retrátil (**`N pendências`** no título e **`M atrasada(s)`** no subtítulo quando houver atraso) exibindo título, data/status, **conta afetada**, valor e verbo explícito (`Pagar` ou `Receber`).
2. Toque em **`Receber`** no salário → feedback imediato (`≤ 50 ms`, botão travado contra duplo clique, `NFR-PERF-002`) → consolida a entrada no caixa (`paid_at`).
3. Como a recorrência possui `allocation_rules` (`REQ-010`), abre automaticamente uma folha única de **Sugestão de Separação** listando as transferências e reservas propostas (ex.: *Reserva de Emergência*, *Casamento*, *Caixinha de Contas* vinculada à fatura e ao financiamento), permitindo ajustar valores e executar tudo em **1 confirmação atômica** (ou dispensar sem efeitos colaterais).

### `UX-FLOW-002` — Consulta "Quanto Posso Gastar Agora?" (`PRD-001` Narrativa 2)
1. Ao abrir `/painel`, sem nenhum clique adicional, o usuário visualiza o valor **Livre para gastar** com a curva visual de 60 dias e os dois números que fecham a conta (`Operacional` e `A vencer`).
2. Em caso de gargalo futuro (`BR-005`), o valor exibe `R$ 0,00` em Coral, a curva cruza a linha tracejada e o badge superior informa a data e o déficit exato (ex.: `Déficit -R$ 340 · 01/Nov`). Toque no card abre o detalhamento cronológico dos eventos gargalo.

### `UX-FLOW-003` — Fluxo Único de Lançamento, Estorno e Quitação em Lote (`REQ-008`, `REQ-009`)
1. Acionado pelo botão global `+` ou pelo botão de ação em `/extrato`, abre **o mesmo formulário unificado** em Mobile e Desktop (eliminando `AUD-UX-008`): seletor de tipo (`Despesa | Entrada | Estorno | Transferência`), valor com input monetário de separador decimal fixo, escopo (`Pessoal | Comercial`), conta/cartão, categoria (aceitando `both`), data e campos secundários recolhidos (`+ Recorrência`, `+ Observação`).
2. Em `/extrato`, tocar em **Selecionar pendentes** filtra automaticamente a lista para exibir **somente os pendentes**, habilita checkboxes e fixa uma barra inferior com contagem, soma total selecionada e dois botões explícitos: **`Reservar`** e **`Quitar lote`** (no *Radar*, o mesmo mecanismo atua sobre as pendências listadas).

### `UX-FLOW-004` — Gestão de Caixinhas, Reservas, "Bater Saldo" e CDI (`PRD-001` Narrativa 3)
1. Em `/carteira`, as contas são organizadas por papel (`Contas Operacionais`, `Caixinha de Contas`, `Caixinhas de Meta` e `Reserva de Emergência`) + cabeçalho de **Patrimônio Total** e evolução mensal (`REQ-015`).
2. **Bater Saldo:** toque em `Bater saldo` em uma conta operacional → informa o saldo real do banco → vê a diferença exata e eventuais pendências abertas daquela conta → confirma o ajuste atômico (`REQ-005`).
3. **Lançar Rendimento (`REQ-006`, `REQ-007`):** em qualquer caixinha (`bills_pocket`, `goal_pocket` ou `emergency_reserve`), o diálogo aceita alternar entre **`Valor que rendeu`** ou **`Saldo atual no banco`** (bloqueando preventivamente se o saldo informado for menor que o saldo no app, `BR-009`). Exclusivamente em `bills_pocket`, oferece escolha atômica do destino do rendimento (`Manter na caixinha`, `Enviar para outra conta` ou `Aplicar em reserva`, `BR-004`).
4. **Reserva de Contas (`REQ-006`):** saque acima do saldo livre na *Caixinha de Contas* é bloqueado inline com atalho direto para **reduzir/desreservar** pendências vinculadas.

### `UX-FLOW-005` — Registro/Edição de Venda, Fiado e Raio-X Comercial (`PRD-001` Narrativa 4)
1. Acionado por `+ → Nova Venda` ou `/comercial/vendas`: **um único formulário enxuto** (eliminando os dois modais monolíticos de 2.000+ linhas de `AUD-UX-009`/`010`): seleciona cliente (ou cria inline sem empilhar 3 modais), adiciona itens do catálogo (com preço editável), escolhe `À vista` (informa conta) ou `Fiado` (informa vencimento e entrada opcional) → confirma atomicamente.
2. Vendas existentes podem ser editadas no mesmo formulário com validação preventiva contra valores já amortizados (`BR-007`).

### `UX-FLOW-006` — Notificações Push e Retrospectiva Mensal *Wrapped* (`PRD-001` Narrativa 5)
1. Toque no sino global abre `/notificacoes` com alertas lidos/não lidos e aba direta de **Preferências & Web Push iOS/Desktop** (`REQ-014`).
2. Toque na pílula do mês anterior no Painel abre `/retrospectiva` em experiência imersiva de cards navegáveis (*Wrapped*) com os 8 blocos canônicos de `REQ-013`, 100% fiéis aos painéis.
