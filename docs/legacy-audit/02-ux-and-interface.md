---
doc_id: AUD-002
title: Diagnóstico do Legado — Experiência de Uso (UX) e Interface (UI)
status: approved
normative: false
owner_scope: legacy-audit
depends_on:
  - GOV-002
last_updated: 2026-12-23
---

# Diagnóstico do Legado — Experiência de Uso (UX) e Interface (UI) (`AUD-002`)

> **Aviso de quarentena (`GOV-AUD-001`):** Este relatório tem caráter estritamente diagnóstico e informativo (`normative: false`). Registra exclusivamente fatos observados no código-fonte de `/home/alexandrerangel/Projetos/financeiro-app` em modo somente-leitura, sem prescrever o Design System ou a arquitetura do Canário 1.0.

---

## Sumário Executivo

A inspeção de interface e experiência de uso nos **113 arquivos `.tsx`** do sistema legado revelou que os principais problemas de usabilidade, lentidão percebida e inconsistência visual decorrem de quatro causas estruturais comprovadas:

1. **Arquitetura de navegação bifurcada e contraditória entre Desktop e Mobile:** O mobile acopla 3 de suas 4 abas a estado React dentro de `/dashboard` (sem URL própria), omite a rota `/vendas` do menu principal e possui divergência na lista de rotas que exibem botão "Voltar".
2. **Duplicação divergente dos fluxos mais frequentes:** Lançar transações e registrar vendas/atendimentos existem em **dois pares distintos de modais/drawers** (desktop vs. ação rápida/mobile) com regras, campos obrigatórios e capacidades incompatíveis entre si, além de empilhamento de até 3 modais encadeados.
3. **Migração visual inacabada e ausência de biblioteca de componentes base:** Não há biblioteca de primitivos acessíveis (Radix/Headless UI) em `package.json`. Apenas **1 arquivo `.tsx`** consome os tokens `canary-*` definidos em `src/app/globals.css`, enquanto **61 arquivos** repetem hexadecimais hardcoded e **46 arquivos** ainda utilizam a paleta legada `zinc-*` + `emerald-*` (com **19 arquivos** misturando ambas).
4. **Lacunas severas de estados de interface, prevenção destrutiva e acessibilidade:** Existem **0 arquivos** `loading.tsx`/`error.tsx`/`not-found.tsx` no App Router, **0 de 40 modais** com `role="dialog"`/`aria-modal`, **0 de 30 arquivos com `<label>`** usando `htmlFor`, **0 arquivos** usando `focus-visible`, modo de privacidade (`showValues`) inoperante em quase todas as telas secundárias e um bug crítico que impede cancelar a exclusão de compras parceladas.

---

## 1. Arquitetura da Informação e Navegação Atual

### Mapa de Rotas e Superfícies de Navegação

O aplicativo autenticado (`src/app/(app)/layout.tsx`) expõe **11 rotas** sob `(app)`:
- **Visão Geral:** `/dashboard`
- **Finanças:** `/transacoes`, `/contas`, `/cartoes`, `/recorrencias`, `/categorias`
- **Negócio (condicionais a `has_business`):** `/vendas`, `/fiados`, `/clientes`, `/mensalidades`, `/produtos`

### Achados

#### `AUD-UX-001` — Navegação Mobile baseada em abas de estado local em `/dashboard` (sem URLs próprias)
- **Classificação:** `confirmed`
- **Evidência:** `src/components/layout/BottomNav.tsx` (`handleTabClick`, linhas 37-42 e 56-61), `src/components/dashboard/DashboardView.tsx` (linhas 543-638), `src/context/MobileNavigationContext.tsx` (`activeTab`, linha 89).
- **Diagnóstico:** Na barra inferior mobile (`BottomNav`), apenas **Extrato** é um `<Link href="/transacoes">`. As outras três abas (**Início**, **Resumo** e **Mais**) são `<button>` que redirecionam para `/dashboard` e alternam o estado React `activeTab` (`'home' | 'summary' | 'more'`). Como não há URL própria para Resumo ou Mais, o usuário não consegue usar o botão "Voltar" nativo do navegador/sistema para alternar entre abas, perde o estado ao recarregar a página e concentra todos os outros 9 módulos atrás de um segundo nível ("Mais") que só existe dentro de `/dashboard`.

#### `AUD-UX-002` — Rota `/vendas` ausente do menu mobile (`MobileMoreView`)
- **Classificação:** `incomplete`
- **Evidência:** `src/components/dashboard/mobile/MobileMoreView.tsx` (linhas 174-278), `src/components/layout/BottomNav.tsx` (linhas 15-25).
- **Diagnóstico:** Embora `/vendas` conste em `MORE_ROUTES` dentro de `BottomNav.tsx` (linha 16), ela **não possui item de menu** em `MobileMoreView.tsx` (que lista `/clientes`, `/mensalidades`, `/fiados`, `/produtos`, `/contas`, `/cartoes`, `/recorrencias` e `/categorias`). No mobile, a tela de histórico e gestão de vendas/atendimentos só é alcançável indiretamente por um link secundário no final de `src/components/dashboard/mobile/MobileSummaryView.tsx` (linha 1459) ou via links internos em `ClientsList.tsx`, tornando-se funcionalmente oculta na navegação primária.

#### `AUD-UX-003` — Contradição em `MORE_ROUTES`: botão "Voltar" desaparece em `/vendas` e `/fiados` no mobile
- **Classificação:** `contradictory`
- **Evidência:** `src/components/layout/BottomNav.tsx` (linhas 15-25) vs. `src/components/layout/MobileBackButton.tsx` (linhas 8-16).
- **Diagnóstico:** `BottomNav.tsx` define `MORE_ROUTES` com **9 rotas** (incluindo `/vendas` e `/fiados`), destacando a aba "Mais" quando o usuário entra nelas. Porém, `MobileBackButton.tsx` define uma lista separada `MORE_ROUTES` com **apenas 7 rotas** (omitindo `/vendas` e `/fiados`). Resultado: ao acessar `/fiados` a partir da aba "Mais" no mobile, o botão "Voltar" não é renderizado.

#### `AUD-UX-004` — Atalho quebrado de Cliente para Nova Venda por divergência de parâmetro de URL
- **Classificação:** `incomplete`
- **Evidência:** `src/components/clients/ClientsList.tsx` (linhas 451, 660 e 878) vs. `src/app/(app)/vendas/page.tsx` (linhas 18 e 38).
- **Diagnóstico:** A página `/vendas` lê exclusivamente `params?.clientId` para abrir o modal de nova venda pré-preenchido com o cliente. Entretanto, em `ClientsList.tsx` linha 660, o link aponta para `` `/vendas?client_id=${client.id}&new=true` `` (snake_case `client_id` em vez de `clientId`), enquanto as linhas 451 e 878 usam `clientId`. O clique nesse atalho leva à tela de vendas sem abrir o modal e sem selecionar o cliente.

#### `AUD-UX-005` — Duplicação de controles de Perfil/Logout e desaparecimento do `AppHeader` no Dashboard Desktop
- **Classificação:** `confirmed`
- **Evidência:** `src/components/layout/AppSidebar.tsx` (linhas 71-96 e 255-316), `src/components/layout/AppHeader.tsx` (linhas 64-66, 68-93 e 145-171), `src/components/dashboard/DashboardView.tsx` (linhas 683-800), `src/components/dashboard/mobile/MobileMoreView.tsx` (linhas 139-165).
- **Diagnóstico:** Em todas as rotas desktop exceto `/dashboard`, o usuário vê simultaneamente avatar, e-mail e botão de sair no rodapé da `AppSidebar` **e** novamente no canto direito do `AppHeader` (com a lógica `handleLogout` duplicada em 3 arquivos). No `/dashboard`, `AppHeader` retorna `null` e `DashboardView` renderiza um cabeçalho próprio paralelo (recriando toggle da sidebar, botão de privacidade, `QuickActionDropdown` e `NotificationBell`), quebrando a estabilidade estrutural do cabeçalho entre páginas.

#### `AUD-UX-006` — Desconexão e inconsistência semântica do alternador de contexto (Negócio vs. Geral/Pessoal)
- **Classificação:** `contradictory`
- **Evidência:** `src/components/dashboard/DashboardView.tsx` (linhas 176 e 741-768), `src/components/dashboard/mobile/MobileHeader.tsx` (linhas 41-66), `src/components/layout/QuickActionDropdown.tsx` (linha 66), `src/components/layout/QuickActionDrawer.tsx` (linhas 87 e 106).
- **Diagnóstico:**
  - No desktop (`DashboardView.tsx`), o seletor alterna entre **`[Nome do Negócio]` e `Geral`** usando um estado local `viewMode`, desconectado de `contextMode` do `MobileNavigationContext`.
  - No mobile (`MobileHeader.tsx`), o seletor alterna entre **`[Nome do Negócio]` e `Pessoal`** usando `contextMode`.
  - No `QuickActionDrawer.tsx` (mobile), os botões "Nova Entrada" e "Nova Saída" chamam `openQuickTransaction(..., 'personal')` com escopo fixo, ignorando o fato de o usuário estar no modo Negócio.
  - No `QuickActionDropdown.tsx` (desktop), o escopo padrão depende de `contextMode`, que não acompanha o toggle local `viewMode` do dashboard desktop.

#### `AUD-UX-007` — Inconsistência de nomenclatura das rotas entre Sidebar, Breadcrumb e BottomNav
- **Classificação:** `confirmed`
- **Evidência:** `src/components/layout/AppSidebar.tsx` (linhas 98-128), `src/components/layout/AppHeader.tsx` (linhas 27-40), `src/components/layout/BottomNav.tsx` (linhas 56-61), `src/app/(app)/vendas/page.tsx` (linha 50).
- **Diagnóstico:** A mesma rota muda de nome dependendo de onde é exibida: `/transacoes` é "Transações" na Sidebar, "Transações & Extrato" no Breadcrumb e "Extrato" no BottomNav; `/fiados` é "Fiados & Cobrança" na Sidebar e "Fiados & Contas a Receber" no Breadcrumb e no MobileMoreView; `/vendas` usa `salesLabel` dinâmico na Sidebar, mas fixa o título estático `"Atendimentos & Vendas"` em `vendas/page.tsx`.

---

## 2. Anatomia da Fricção nas Tarefas Principais

### Achados

#### `AUD-UX-008` — Dois fluxos distintos e incompatíveis para registrar uma Transação
- **Classificação:** `contradictory`
- **Evidência:** `src/components/transactions/TransactionModal.tsx` (603 linhas; linhas 163-175 e 194-206) vs. `src/components/layout/MobileQuickTransactionModal.tsx` (543 linhas; linhas 88-94 e 384-400).
- **Diagnóstico:** Clicar em "Novo" no cabeçalho desktop (`QuickActionDropdown`) ou no botão `+` mobile (`QuickActionDrawer`) abre `MobileQuickTransactionModal`, enquanto clicar em adicionar/editar na página `/transacoes` ou no botão de despesa do dashboard abre `TransactionModal`. Os dois formulários possuem regras e campos conflitantes:
  - **`TransactionModal.tsx`:** não permite escolher Pix, Dinheiro ou Transferência — força `payment_method` hardcoded (`income` → `'transfer'`, `expense` → `'debit'`, `credit` → `'credit'`). Possui campo de observações (`notes`), conta de reserva (`reserved_account_id`) e aceita categorias com `type === 'both'`.
  - **`MobileQuickTransactionModal.tsx`:** permite escolher forma de pagamento (`pix`, `cash`, etc.) e oferece "Salvar e continuar" (`keepOpen`), mas **não** suporta edição, **não** possui campo de observações nem conta de reserva, e filtra categorias com `c.type !== type` (excluindo indevidamente categorias do tipo `'both'`).

#### `AUD-UX-009` — Dois fluxos monolíticos (>2.000 linhas somadas) e divergentes para registrar Venda/Atendimento
- **Classificação:** `contradictory`
- **Evidência:** `src/components/sales/NewSaleModal.tsx` (1.064 linhas; linhas 56, 65, 115-182, 239-255, 290-293) vs. `src/components/layout/MobileNewSaleDrawer.tsx` (1.027 linhas; linhas 77, 86-89, 153-173, 247, 275).
- **Diagnóstico:** Registrar um atendimento pelo atalho global (`QuickActionDropdown`/`QuickActionDrawer`) abre `MobileNewSaleDrawer`, enquanto fazê-lo pela página `/vendas` abre `NewSaleModal`. Além de duplicarem mais de 2.000 linhas de UI e estado:
  - `NewSaleModal` exige nome do cliente obrigatório, permite alterar data da venda (`saleDate`), editar preço unitário por item (`handleUpdatePrice`), adicionar observações (`notes`) e vincular peças/insumos inclusos em serviços (`is_service_component`).
  - `MobileNewSaleDrawer` dispensa cliente (usa `'Cliente Balcão'`), trava a data em hoje (`getTodayYMD()`), não permite editar preço unitário nem peças inclusas, mantém `notes` como estado morto (`const [notes] = useState('')`), mas oferece um prompt pós-venda para salvar item avulso no catálogo (`promptSaveItem`) inexistente em `NewSaleModal`.

#### `AUD-UX-010` — Alta carga cognitiva e encadeamento de até 3 modais no fluxo de Venda/Atendimento
- **Classificação:** `confirmed`
- **Evidência:** `src/components/sales/NewSaleModal.tsx` (linhas 54, 68-75, 288-300), `src/components/layout/MobileNewSaleDrawer.tsx` (linhas 81-98).
- **Diagnóstico:** Um único formulário de nova venda concentra simultaneamente: busca/seleção de cliente, cadastro de novo cliente, catálogo de serviços/produtos, criação de item avulso, vínculo de insumos/peças, forma de pagamento, conta de destino, vencimento de fiado, valor e método de entrada parcial, ativação de mensalidade recorrente com dia de vencimento e observações (12+ grupos de campos no mesmo modal rolável). Na prática, um atendimento a prazo para cliente novo exige **encadear até 3 camadas de modais**: `NewSaleModal`/`MobileNewSaleDrawer` → `ClientModal` (filho) → `SaleCreditReceiptModal` ou `SaleReceiptModal` (pós-submissão), além de possível prompt adicional para salvar item avulso no catálogo.

#### `AUD-UX-011` — Telas de listagem expõem CRUD denso sem busca padronizada e com excesso de controles por tela
- **Classificação:** `confirmed`
- **Evidência:** `src/components/transactions/TransactionsView.tsx` (1.035 linhas), `src/components/clients/ClientsList.tsx` (975 linhas), `src/components/sales/SalesView.tsx` (519 linhas), `src/components/accounts/AccountsList.tsx` (584 linhas), `src/components/products/ProductsList.tsx`, `src/components/recurrences/RecurrencesList.tsx`.
- **Diagnóstico:** Telas operacionais de alto uso concentram toda a lógica de filtros, cálculos, listagens e múltiplos modais em componentes monolíticos (acima de 500–1.000 linhas). Além disso, o comportamento de busca e filtragem não é uniforme: `TransactionsView`, `FiadosView`, `ClientsList`, `CategoriesList` e `SubscriptionsList` oferecem busca textual, enquanto `SalesView`, `ProductsList`, `AccountsList`, `CreditCardsList` e `RecurrencesList` não possuem campo de busca (em `SalesView`, o filtro limita-se a 3 botões: Hoje / Pendentes / Todas).

#### `AUD-UX-012` — Densidade vertical excessiva na Sidebar Desktop
- **Classificação:** `confirmed`
- **Evidência:** `src/components/layout/AppSidebar.tsx` (linhas 98-128, 138-141, 165 e 190).
- **Diagnóstico:** Com o modo negócio ativo, a `AppSidebar` renderiza 11 itens de navegação com altura fixa `h-[56px]` cada (616px apenas nos itens), somados a logo (`pt-8` + `h-[54px]` + `mt-[35px]` = 121px), 3 cabeçalhos de seção, card de configurações do negócio e rodapé de perfil. O total ultrapassa 860px, forçando rolagem interna na navegação lateral em notebooks padrão (768px–900px de altura útil) e ocultando os módulos inferiores do negócio até que o usuário role o menu.

---

## 3. Dívida Visual e Fragmentação de Componentes

### Achados

#### `AUD-UX-013` — Design Tokens declarados em `globals.css` são ignorados por 99% do código
- **Classificação:** `confirmed`
- **Evidência:** `src/app/globals.css` (linhas 3-48), `src/app/layout.tsx` (linhas 20, 61 e 69-73), `src/components/ui/CanaryLogo.tsx`.
- **Diagnóstico:** `globals.css` declara 13 tokens semânticos (`--color-canary-bg`, `--color-canary-surface`, `--color-canary-500`, etc.) via `@theme inline`. Contudo, **apenas 1 arquivo `.tsx`** em todo o repositório (`CanaryLogo.tsx`) utiliza classes `canary-*`. Os demais **61 arquivos** com visual atualizado repetem literais hexadecimais hardcoded (`bg-[#080B11]`, `bg-[#0D121F]`, `bg-[#151D30]`, `border-[#1E293B]`, `text-[#FACC15]`). Além disso, o próprio `src/app/layout.tsx` sobrescreve o fundo `#080B11` do `globals.css` com `bg-zinc-950`, define `themeColor: "#09090b"` e estiliza o `<Toaster>` com `#18181b`/`#27272a` hardcoded.

#### `AUD-UX-014` — Coexistência de duas identidades visuais distintas (paleta legada `zinc`/`emerald` vs. `Canário PRO`)
- **Classificação:** `confirmed`
- **Evidência:** Varredura nos 113 `.tsx` de `src/`: `src/components/ui/ConfirmDialog.tsx` (linhas 49-103), `src/components/dashboard/mobile/MobileHeader.tsx` (linhas 41-66, 81-89, 96-116), `src/components/layout/MobileBackButton.tsx` (linhas 42-44), `src/components/layout/PageHeader.tsx` (linhas 26-32), `src/components/dashboard/mobile/MobileSummaryView.tsx`, `src/components/dashboard/CategoryEvolutionModal.tsx`, `src/components/fiados/EditSaleDebtModal.tsx`.
- **Diagnóstico:** A refatoração visual foi aplicada parcialmente, dividindo o produto em três grupos visuais:
  - **42 arquivos** usam exclusivamente os hexadecimais azul-escuro/amarelo (`#080B11` / `#0D121F` / `#FACC15`);
  - **27 arquivos** permanecem exclusivamente na paleta legada `zinc-*` + `emerald-*` / `blue-500` (incluindo componentes globais críticos como `ConfirmDialog`, `MobileHeader`, `MobileBackButton`, `PageHeader` e `layout.tsx`);
  - **19 arquivos** misturam **ambas as paletas dentro do mesmo arquivo** (ex.: `TransactionsView.tsx`, `SalesView.tsx`, `ClientsList.tsx`, `AccountsList.tsx`, `SubscriptionsList.tsx`).
  No mobile, o contraste é imediato na mesma tela: `MobileHeader` renderiza abas em verde esmeralda/azul sobre cinza `zinc-900`, enquanto `BottomNav` e os cards abaixo usam amarelo `#FACC15` sobre azul-petróleo `#0D121F`.

#### `AUD-UX-015` — Ausência total de biblioteca de primitivos de UI e duplicação massiva de modais/drawers artesanais
- **Classificação:** `confirmed`
- **Evidência:** `package.json` (linhas 14-26), `src/components/ui/` (apenas 5 arquivos: `CanaryLogo.tsx`, `ConfirmDialog.tsx`, `CurrencyInput.tsx`, `ExportDropdown.tsx`, `SegmentIcon.tsx`).
- **Diagnóstico:** Não existe camada de componentes base reutilizáveis (`Button`, `Input`, `Select`, `Modal`, `Drawer`, `Card`, `Badge`, `Tabs`, `Table`, `Skeleton`, `EmptyState`). Todos os **40 overlays/modais/drawers** reimplementam manualmente backdrop (`fixed inset-0 bg-black/...`), container, cabeçalho, botão `X`, bordas (`rounded-2xl` vs `rounded-3xl`) e animações. O mesmo ocorre com inputs monetários (`CurrencyInput` usado em 18 arquivos, mas `<input type="number">` ainda presente em 7 arquivos) e cabeçalhos de página (`PageHeader` usado em 9 páginas secundárias, omitido em `/fiados`).

#### `AUD-UX-016` — Identidade de marca e copy de segmento fragmentados após pivô multi-segmento
- **Classificação:** `confirmed`
- **Evidência:** `src/app/layout.tsx` (linhas 27-35), `src/components/layout/AppSidebar.tsx` (linhas 150-154), `src/components/clients/ClientHistoryModal.tsx`, `src/components/subscriptions/SubscriptionModal.tsx`, `src/components/subscriptions/SubscriptionReceiptWhatsAppModal.tsx`, `src/components/layout/MobileQuickTransactionModal.tsx` (linha 345), `src/components/dashboard/LegacyWelcomeBanner.tsx`.
- **Diagnóstico:** Os metadados globais (`layout.tsx`) e o fallback de breadcrumb (`AppHeader.tsx` linha 47) ainda exibem `"Finanças Pessoais"` / `"Finanças App"`, enquanto a UI interna exibe `"Canário PRO"`. Paralelamente, textos voltados ao usuário final mantêm referências fixas a **"barbearia"** (ex.: placeholder `'Ex: Lâminas de barbear, luz'` em `MobileQuickTransactionModal.tsx`, templates e descrições em `ClientHistoryModal.tsx`, `SubscriptionModal.tsx` e `SubscriptionReceiptWhatsAppModal.tsx`), quebrando a coerência para usuários de outros segmentos selecionáveis no onboarding (`OnboardingModal.tsx`).

#### `AUD-UX-017` — Classes utilitárias inexistentes no setup Tailwind v4
- **Classificação:** `confirmed`
- **Evidência:** `src/components/layout/BottomNav.tsx` (linha 64: `pb-safe`), `src/components/layout/AppSidebar.tsx` (linha 165: `scrollbar-thin scrollbar-thumb-slate-800`), `src/app/globals.css`, `package.json`.
- **Diagnóstico:** Componentes de layout aplicam classes utilitárias (`pb-safe`, `scrollbar-thin`, `scrollbar-thumb-slate-800`, `animate-in`, `fade-in`, `zoom-in-95`) que não possuem definição em `globals.css` nem plugins correspondentes (`tailwindcss-animate`, `tailwind-scrollbar`) em `package.json`. Consequentemente, animações de entrada de modais e o espaçamento de área segura (*safe area*) inferior em iOS/PWA não têm efeito real.

---

## 4. Estados de Interação, Feedback e Velocidade Percebida

### Achados

#### `AUD-UX-018` — Bug crítico de ação destrutiva: impossível cancelar exclusão de compra parcelada
- **Classificação:** `confirmed`
- **Evidência:** `src/components/transactions/TransactionsView.tsx` (linhas 238-274) e `src/components/ui/ConfirmDialog.tsx` (linhas 27-42 e 76-92).
- **Diagnóstico:** Ao clicar em excluir uma despesa parcelada (`installment_group_id && total_installments > 1`), `TransactionsView.tsx` usa o `ConfirmDialog` binário (`Promise<boolean>`) com `confirmLabel: 'Excluir Todas'` e `cancelLabel: 'Excluir Só Esta'`, atribuindo `deleteEntireGroup = choice` sem checar cancelamento. Como fechar o modal pelo botão `X` resolve a Promise com `false` — o mesmo valor de `'Excluir Só Esta'` — **qualquer tentativa de fechar ou cancelar o diálogo executa `deleteTransaction(t.id, false)` e exclui a parcela irreversivelmente**.

#### `AUD-UX-019` — Ausência total de `loading.tsx`, `error.tsx` e `not-found.tsx` no App Router
- **Classificação:** `confirmed`
- **Evidência:** Estrutura de `src/app/` (nenhum arquivo `loading.tsx`, `error.tsx`, `not-found.tsx` ou `global-error.tsx` encontrado), `src/components/dashboard/mobile/MobileMoreView.tsx` (linhas 84 e 354-357).
- **Diagnóstico:** Nenhuma das 11 rotas autenticadas fornece estado de transição (`loading.tsx`) nem fronteira de erro amigável (`error.tsx`). Durante a navegação entre rotas Server Component, a tela atual permanece estática até o servidor concluir todas as consultas ao Supabase — gerando forte percepção de travamento. Em `MobileMoreView.tsx`, tentou-se contornar essa ausência com um `setTimeout(() => setNavigatingHref(null), 600)` artificial que desliga o indicador após 600ms independentemente de a rota ter carregado ou não.

#### `AUD-UX-020` — Tela em branco temporária e refetch redundante no Dashboard Desktop
- **Classificação:** `confirmed`
- **Evidência:** `src/components/dashboard/DashboardView.tsx` (linhas 69-77 e 409-447).
- **Diagnóstico:**
  1. `BusinessDashboardView` e `GeneralDashboardView` são carregados via `next/dynamic(..., { ssr: false })` **sem prop `loading`** (diferente de `MobileSummaryView` e `MobileMoreView`). No desktop, o conteúdo principal do dashboard nasce vazio até o bundle cliente ser baixado e hidratado.
  2. Na linha 411, o `useEffect` só pula o refetch inicial se `initialTransactions.length > 0`. Para contas novas ou meses sem lançamentos (`initialTransactions.length === 0`), o cliente dispara imediatamente **7 Server Actions em paralelo** (`getTransactions` x2, `getBusinessDashboardData`, `getGeneralDashboardData`, `getAccounts`, `getUpcomingAndOverdueBills`, `getPendingIncomeReceipts`) duplicando exatamente o que o SSR acabou de entregar.

#### `AUD-UX-021` — Modo de privacidade (`showValues`) inoperante em quase todas as páginas secundárias
- **Classificação:** `confirmed`
- **Evidência:** `src/components/layout/AppHeader.tsx` (linhas 127-139) vs. lista completa de consumidores de `showValues` (apenas 11 arquivos: `AppHeader`, `MobileNavigationContext`, `DashboardView`, `BusinessDashboardDesktop`, `GeneralDashboardDesktop`, `BusinessDashboardMobile`, `GeneralDashboardMobile`, `MobileHeader`, `MobileMoreView`, `MobileSummaryView`, `WalletInvoiceCard`).
- **Diagnóstico:** O `AppHeader` exibe o botão de ocultar valores sensíveis (`Eye`/`EyeOff`) em **todas** as 10 páginas secundárias desktop (`/transacoes`, `/vendas`, `/fiados`, `/clientes`, `/mensalidades`, `/produtos`, `/contas`, `/cartoes`, `/recorrencias`, `/categorias`). Contudo, com exceção parcial de `WalletInvoiceCard` em cartões, **nenhuma dessas telas lê `showValues`**. O usuário clica no ícone, vê o ícone mudar para `EyeOff` em amarelo, mas todos os saldos, receitas, faturas e dívidas permanecem expostos na tela.

#### `AUD-UX-022` — Inconsistência de feedback de erro e validação entre formulários
- **Classificação:** `confirmed`
- **Evidência:** `src/components/transactions/TransactionModal.tsx` (linhas 181-188 e 372-376), `src/components/layout/MobileQuickTransactionModal.tsx` (linhas 114-128), `src/components/sales/NewSaleModal.tsx` (linhas 185-193 vs. 290-300).
- **Diagnóstico:** Não há padrão único de validação inline por campo. `TransactionModal` exibe um único banner `error` no topo do modal; `MobileQuickTransactionModal` usa apenas `toast.error(...)` (fora do contexto visual do campo); `NewSaleModal` mistura `toast.error(...)` para itens avulsos e banner `error` no topo para submissão. Nenhum deles destaca visualmente qual campo específico falhou na validação.

---

## 5. Responsividade e Acessibilidade Básica

### Achados

#### `AUD-UX-023` — Zero acessibilidade estrutural em todos os 40 modais, drawers e diálogos
- **Classificação:** `confirmed`
- **Evidência:** Varredura nos 40 arquivos com `fixed inset-0` (incluindo `ConfirmDialog.tsx`, `TransactionModal.tsx`, `MobileQuickTransactionModal.tsx`, `NewSaleModal.tsx`, `MobileNewSaleDrawer.tsx`, `QuickActionDrawer.tsx`, `OnboardingModal.tsx`, `AccountModal.tsx`, `ClientModal.tsx`, `CreditCardModal.tsx`, etc.).
- **Diagnóstico:**
  - **0 de 40** modais/drawers declaram `role="dialog"`, `aria-modal="true"` ou `aria-labelledby`.
  - **39 de 40** não tratam a tecla `Escape` para fechar (apenas `MonthlyWrappedModal.tsx` implementa `Escape`; em `QuickActionDropdown.tsx` também há `Escape`, mas não é modal).
  - **Nenhum** implementa *focus trap* (o foco por `Tab` escapa para elementos atrás do backdrop) nem restauração de foco ao fechar.
  - Botões de fechar (`<X />`) em modais como `TransactionModal.tsx` (linhas 283-288), `MobileQuickTransactionModal.tsx` (linhas 234-240), `QuickActionDrawer.tsx` (linhas 49-55) e `ConfirmDialog.tsx` (linhas 76-82) não possuem `aria-label`.

#### `AUD-UX-024` — Semântica de formulários quebrada: 0% de associação `label` ↔ `input`
- **Classificação:** `confirmed`
- **Evidência:** Varredura em todos os 30 arquivos `.tsx` contendo `<label` (ex.: `TransactionModal.tsx` linhas 381 e 400, `MobileQuickTransactionModal.tsx` linhas 337, 359 e 385, `NewSaleModal.tsx`, `OnboardingModal.tsx`).
- **Diagnóstico:** Em **0 de 30 arquivos** há uso de `htmlFor` vinculando `<label>` ao `id` do respectivo controle (`<input>`, `<select>`, `<textarea>`). Isso prejudica leitores de tela, testes automatizados por rótulo acessível e impede que clicar no texto do rótulo foque o campo correspondente (reduzindo a área útil de clique/toque, especialmente em mobile).

#### `AUD-UX-025` — Navegação por teclado sem indicador de foco visível (`focus-visible`)
- **Classificação:** `confirmed`
- **Evidência:** Varredura nos 113 arquivos `.tsx` (`focus-visible` = 0 ocorrências); `TransactionModal.tsx` (linha 386: `focus:outline-none`), `MobileQuickTransactionModal.tsx` (linhas 330, 353, 367, 397: `focus:outline-none`), `AppSidebar.tsx`, `BottomNav.tsx`.
- **Diagnóstico:** Nenhum componente do aplicativo utiliza `focus-visible:` para feedback de foco via teclado. Diversos campos de entrada removem explicitamente o contorno nativo com `focus:outline-none` (inclusive no input principal de valor de `MobileQuickTransactionModal.tsx` linha 330, que não adiciona nem troca de borda ao focar), e a maioria dos botões e links estiliza apenas `hover:` e `active:`, deixando o usuário de teclado sem referência visual de onde está o foco.

#### `AUD-UX-026` — Divisão rígida de UI por viewport em `DashboardView` e fragilidade de responsividade em telas intermediárias
- **Classificação:** `confirmed`
- **Evidência:** `src/components/dashboard/DashboardView.tsx` (linhas 164, 543 e 683), `src/hooks/useIsMobile.ts` (linhas 9-23), `src/components/layout/AppShell.tsx` (linhas 69-77), `src/components/clients/ClientsList.tsx` (`<table>` com `overflow-x-auto`), `src/components/dashboard/mobile/MobileSummaryView.tsx` (1.502 linhas).
- **Diagnóstico:** Em vez de um layout responsivamente fluido, o Dashboard bifurca completamente a árvore React em `useIsMobile(768)` — montando componentes inteiramente distintos (`BusinessDashboardMobile` / `GeneralDashboardMobile` / `MobileSummaryView` vs. `BusinessDashboardDesktop` / `GeneralDashboardDesktop`). Isso duplica manutenção, gera risco de divergência de dados/funcionalidades entre mobile e desktop e produz uma zona apertada em tablets (`768px–1024px`), onde a `AppSidebar` fixa de `232px` já entra em vigor (`md:flex` / `md:pl-[232px]`), deixando apenas ~536px de área útil para cabeçalhos e grids pensados para desktop amplo (tanto que `DashboardView` só alinha seu cabeçalho em linha única a partir de `2xl:flex-row`).

#### `AUD-UX-027` — Textos secundários e rótulos muito pequenos (`9px–11px`) com baixo contraste em fundo escuro
- **Classificação:** `probable`
- **Evidência:** `src/components/layout/AppSidebar.tsx` (linhas 171, 243, 294: `text-[10px] text-[#64748B]`), `src/components/layout/BottomNav.tsx` (linhas 81, 101, 133, 153: `text-[10px]`), `src/components/dashboard/mobile/MobileMoreView.tsx` (linha 311: `text-[9px]`), `src/components/sales/SalesView.tsx` (linhas 200, 220, 240: `text-[10px] text-[#64748B]`).
- **Diagnóstico:** Há uso recorrente de tipografia microscópica (`text-[9px]`, `text-[10px]`, `text-[11px]`) combinada com a cor `#64748B` sobre fundos `#080B11` e `#0D121F` (razão de contraste estimada próxima de ~3.8:1–4.2:1 sobre `#0D121F`, abaixo do mínimo WCAG AA de 4.5:1 para texto pequeno), dificultando a legibilidade de subtítulos, legendas de cards e rótulos de navegação, especialmente sob iluminação externa no uso mobile.
