---
doc_id: CR-003
title: Corrigir crash na tela de Configurações (/configuracoes) e fallback de erro do roteador
status: verified
normative: false
owner_scope: change-management
change_level: 1
depends_on:
  - GOV-006
  - PRD-003
  - UX-001
  - UX-002
  - CTR-001
last_updated: 2026-12-28
---

# Solicitação de Mudança `CR-003` — Corrigir crash na tela de Configurações (`/configuracoes`) e fallback de erro do roteador

## 1. Problema Observado e Evidências

- **Ambiente / Superfície:** Aplicação autenticada online (Mobile iOS Safari PWA `390×844` e Desktop `1920×1080`) ao acionar o botão de Configurações no cabeçalho mobile ou no rodapé da Sidebar desktop (`/configuracoes`).
- **Sintoma observado:** Ao navegar para `/configuracoes`, o aplicativo renderiza uma tela preta contendo apenas a mensagem genérica em inglês `"Something went wrong"` (fallback padrão não estilizado do TanStack Router).
- **Comportamento esperado:**
  - Conforme [`UX-001`](../design/02-information-architecture-and-flows.md) (`UX-IA-001`), [`UX-002`](../design/03-screens-and-interaction-specs.md) (`UX-SCR-007`) e [`PRD-003`](../product/03-functional-requirements.md) (`REQ-001`, `REQ-002`), `/configuracoes` deve exibir o perfil Google OAuth, preferências pessoais, alternância do Modo Comercial, seção de Notificações/Web Push e botão de encerramento de sessão.
  - Conforme [`UX-002`](../design/03-screens-and-interaction-specs.md) (`UX-SCR-000`) e [`CTR-001`](../architecture/03-contracts-and-interfaces.md) (`CTR-ERR-001`), qualquer erro inesperado de interface/execução deve exibir estado `error` em português com visual *dark-first* do Design System, confirmando explicitamente que nenhum saldo foi alterado e oferecendo botão **`Tentar novamente`** (jamais tela preta com texto em inglês).

---

## 2. Causa-Raiz Comprovada no Código

A investigação em modo somente-leitura confirmou que os botões de navegação em `src/web/components/ui/app-shell.tsx` (linhas `201`, `221` e `278`) e a declaração da rota em `src/web/routes/router.tsx` (linhas `648–663`) estão íntegros. O defeito é causado por uma **divergência de contrato em tempo de execução** no endpoint `GET /api/v1/push/subscriptions`, amplificada pela **ausência de `errorComponent` customizado no roteador**:

### 2.1 Divergência de contrato `items` vs. `subscriptions` em `GET /api/v1/push/subscriptions`
1. **Backend real (`src/server/app.ts:907–911` → `src/server/modules/notifications/service.ts:361–377`):**
   `listPushSubscriptions()` retorna o payload com a propriedade **`items`**:
   ```ts
   export async function listPushSubscriptions(
     db: Database,
     userId: string,
     env: ServerEnv,
   ): Promise<{ vapidPublicKey: string | null; items: PushSubscriptionDto[] }> {
     ...
     return {
       vapidPublicKey: vapid?.publicKey ?? null,
       items: rows.map(toPushSubscriptionDto),
     };
   }
   ```
2. **Cliente HTTP frontend (`src/web/lib/api-client.ts:1490–1502`):**
   `fetchPushSubscriptions()` faz um *type cast* inseguro (`as { ... }`) declarando **`subscriptions`** em vez de `items`, mascarando a incompatibilidade durante o `tsc --noEmit`:
   ```ts
   export async function fetchPushSubscriptions(
     customFetch?: typeof fetch,
   ): Promise<{ vapidPublicKey: string | null; subscriptions: PushSubscriptionDto[] }> {
     ...
     return (await response.json()) as {
       vapidPublicKey: string | null;
       subscriptions: PushSubscriptionDto[];
     };
   }
   ```
   Além disso, `src/domain/contracts/notifications.ts` não exporta um DTO compartilhado para a resposta de `GET /api/v1/push/subscriptions` (diferentemente de `NotificationsListResponseDto`, linhas `135–141`, que já padroniza `items`).
3. **Crash em renderização (`src/web/features/settings/settings-page.tsx:36, 316–323`):**
   Assim que `usePushSubscriptionsQuery` resolve `HTTP 200`, `pushQuery.data` contém `{ vapidPublicKey, items: [...] }` e `pushQuery.data.subscriptions` é `undefined`. Na linha `319`, o componente executa:
   ```tsx
   <PushSettingsCard
     vapidPublicKey={pushQuery.data.vapidPublicKey}
     subscriptionsCount={pushQuery.data.subscriptions.length}
   ```
   Isso dispara imediatamente `TypeError: Cannot read properties of undefined (reading 'length')` durante a renderização do React.
4. **Por que `/notificacoes` não apresentou o mesmo crash:**
   Em `src/web/features/notifications/notifications-page.tsx` (linhas `308–311`), `<PushSettingsCard>` recebe `subscriptionsCount={data.pushSubscriptionsCount}` vindo de `GET /api/v1/notifications`, sem chamar `fetchPushSubscriptions()`.

### 2.2 Ausência de `ErrorBoundary` / `errorComponent` em português no roteador
- Em `src/web/routes/router.tsx`, nem `rootRoute` (linhas `158–175`), nem `authenticatedLayoutRoute` (linhas `211–214`), nem `createRouter()` (linhas `684–688`) configuram `errorComponent` ou `defaultErrorComponent`, e `src/web/App.tsx` (linhas `45–51`) não envolve a árvore em `ErrorBoundary` próprio.
- Diante da exceção síncrona de renderização em `SettingsPage`, o `CatchBoundary` interno do `@tanstack/react-router` captura o erro e renderiza seu fallback padrão em inglês (`"Something went wrong!"`) sem estilização sobre o fundo escuro `#090A0D`.

### 2.3 Por que a suíte automatizada atual não detectou o defeito
- **Teste de componente (`tests/components/features/settings-page.test.tsx:51–72`):** o mock de `fetch` não interceptava `/api/v1/push/subscriptions` e devolvia HTTP `500`, mantendo `pushQuery.data === undefined`. O teste exercitava apenas o card de fallback (`settings-page.tsx:325–353`) e nunca montava `<PushSettingsCard>`.
- **Teste E2E (`tests/e2e/helpers/slice6-mock.ts:526–535`):** o mock de rede respondia `GET /api/v1/push/subscriptions` com `{ vapidPublicKey, subscriptions }` (linha `532`), reproduzindo o formato incorreto esperado pelo frontend em vez do payload real `{ vapidPublicKey, items }` do backend.
- **Teste de integração backend (`tests/integration/mod008-wrapped-notifications-cron.test.ts:407–441`):** validava `POST /api/v1/push/subscriptions` e `POST /api/v1/push/test`, sem validar explicitamente o contrato de leitura `GET /api/v1/push/subscriptions`.

---

## 3. Análise de Impacto e Riscos

- **Nível da mudança (`GOV-SCM-001`):** **Nível 1 (Tático / Bug)** — corrige divergência de contrato interno entre backend e cliente tipado (`CTR-ERR-001`) e adiciona fallback de erro aderente a `UX-SCR-000`, sem alterar regras de negócio (`BR-*`), banco de dados (`DB-001`) nem rotas públicas (`CTR-001`).
- **Papéis da Onda 3 envolvidos:**
  - `AGT-BE-001` (`src/domain/contracts/notifications.ts`, `src/server/modules/notifications/service.ts` e `tests/integration/mod008-wrapped-notifications-cron.test.ts`): padronizar o DTO compartilhado `PushSubscriptionsListResponseDto` e cobrir `GET /api/v1/push/subscriptions` em teste de integração.
  - `AGT-FE-001` (`src/web/lib/api-client.ts`, `src/web/features/settings/settings-page.tsx`, `src/web/routes/router.tsx` e testes de componente): alinhar `fetchPushSubscriptions()` e `SettingsPage` ao DTO canônico (`items`) e configurar `defaultErrorComponent` aderente a `UX-SCR-000`.
  - `AGT-QA-001` (`tests/e2e/helpers/slice6-mock.ts` e validação E2E/a11y): corrigir o mock E2E para refletir o payload real do servidor (`items`) e validar `/configuracoes` em Mobile (`390×844`) e Desktop (`1920×1080`) com zero violações `axe-core`.
- **Módulos / Telas / Specs afetados:**
  - `MOD-008` (contrato de leitura de assinaturas Web Push — sem quebra de payload do servidor);
  - Tela `/configuracoes` (`UX-SCR-007` — Desktop e Mobile iOS PWA);
  - Tratamento global de erros de renderização no roteador (`UX-SCR-000` — todas as rotas);
  - Offline/A11y: mantém bloqueio seguro de mutações quando offline em `/configuracoes` e conformidade WCAG 2.1 AA.
- **Riscos de regressão:**
  - Mocks de testes que ainda retornem `{ subscriptions }` quebrarão corretamente se não forem alinhados ao DTO compartilhado (`PushSubscriptionsListResponseDto`);
  - O `defaultErrorComponent` não deve interferir no redirecionamento `401 -> /entrar` nem mascarar o `notFoundComponent` já existente em `src/web/routes/router.tsx`.

---

## 4. Proposta de Solução

1. **Contrato compartilhado ponta a ponta (`src/domain/contracts/notifications.ts` e `src/server/modules/notifications/service.ts`):**
   - Declarar e exportar `PushSubscriptionsListResponseDto` em `src/domain/contracts/notifications.ts`:
     ```ts
     export interface PushSubscriptionsListResponseDto {
       vapidPublicKey: string | null;
       items: PushSubscriptionDto[];
     }
     ```
   - Tipar o retorno de `listPushSubscriptions` em `src/server/modules/notifications/service.ts` com `Promise<PushSubscriptionsListResponseDto>` (mantendo 100% de compatibilidade com o JSON já retornado pelo servidor em produção).
2. **Correção do cliente HTTP e da tela `/configuracoes` (`src/web/lib/api-client.ts` e `src/web/features/settings/settings-page.tsx`):**
   - Tipar `fetchPushSubscriptions()` em `src/web/lib/api-client.ts` com `Promise<PushSubscriptionsListResponseDto>` (eliminando o tipo divergente `{ subscriptions }`).
   - Atualizar `SettingsPage` (`src/web/features/settings/settings-page.tsx:319`) para ler `subscriptionsCount={pushQuery.data.items.length}` (com fallback defensivo `pushQuery.data.items?.length ?? 0` caso um cache persistido antigo no IndexedDB ainda esteja em transição).
3. **Fallback global de erro em português (`src/web/routes/router.tsx`):**
   - Configurar `defaultErrorComponent` em `createRouter()` (e/ou `errorComponent` em `rootRoute`) renderizando `<ScreenStateView state="error" ... />` dentro do canvas *dark-first* (`bg-surface-canvas text-text-primary`), informando claramente que **nenhum saldo ou configuração foi alterado**, com botão **`Tentar novamente`** (executando `reset()` do boundary + invalidação/recarregamento da rota) e ação secundária para voltar ao `/painel`.
4. **Blindagem contra regressão (Integração + Componente + E2E):**
   - Adicionar asserção de `GET /api/v1/push/subscriptions` em `tests/integration/mod008-wrapped-notifications-cron.test.ts` validando `{ vapidPublicKey, items }`.
   - Atualizar `tests/components/features/settings-page.test.tsx` para responder `GET /api/v1/push/subscriptions` com `{ vapidPublicKey, items: [...] }` e garantir a renderização estável de `<PushSettingsCard>` com a contagem correta.
   - Adicionar teste de componente em `tests/components/features/router-and-states.test.tsx` garantindo que uma falha inesperada de renderização exiba o estado de erro em português (sem `"Something went wrong"`).
   - Alinhar `tests/e2e/helpers/slice6-mock.ts:532` para retornar `{ vapidPublicKey, items: subscriptions }` (espelhando fielmente `PushSubscriptionsListResponseDto`).

> **Alternativa descartada:** alterar o backend para retornar `subscriptions` em vez de `items` quebraria a convenção uniforme já adotada em `NotificationsListResponseDto.items` e nos demais endpoints de listagem do Canário, além de introduzir mudança de payload em produção sem necessidade.

---

## 5. Critérios Objetivos de Aceitação

- [x] Navegar para `/configuracoes` via botão do cabeçalho mobile (`390×844`) ou rodapé da Sidebar desktop (`1920×1080`) com `GET /api/v1/push/subscriptions` retornando `{ vapidPublicKey, items: [...] }` renderiza integralmente a tela de Configurações (Perfil, Modo Comercial, card Web Push com contagem correta e Sessão) sem exceções no console nem tela preta.
- [x] `PushSubscriptionsListResponseDto` é compartilhado entre `src/domain/contracts/notifications.ts`, `src/server/modules/notifications/service.ts` e `src/web/lib/api-client.ts`, eliminando a divergência de tipos em compilação.
- [x] Erros inesperados de renderização em qualquer rota exibem fallback *dark-first* em português com confirmação de que nenhum saldo foi alterado e botão `Tentar novamente` (sem `"Something went wrong"`).
- [x] Testes de regressão cobrem: `GET /api/v1/push/subscriptions` em integração Postgres, renderização de `SettingsPage` com payload real `{ vapidPublicKey, items }` em teste de componente, fallback de erro do roteador e mock E2E alinhado em `tests/e2e/helpers/slice6-mock.ts`.
- [x] Os 4 portões do CI (`GOV-CI-001`: `validate-docs`, `typecheck` + `build`, testes unitários/componentes/integração Postgres e E2E Playwright `390×844` + `1920×1080`) passam sem violações `axe-core`.

---

## 6. Verificação e Fechamento

- **Branch:** `fix/cr-003-settings-route-crash`
- **Parecer Independente (`AGT-QA-001`):** **Aprovado** (0 defeitos abertos, 0 violações críticas/sérias `axe-core` WCAG 2.1 AA).
- **Commits auditados (com `write_scope` estrito por papel):**
  - `66096d9` — `docs(cr): registrar CR-003 aprovado para corrigir crash em /configuracoes e fallback de erro`
  - `fed9325` (`AGT-BE-001`) — `fix(backend): padronizar PushSubscriptionsListResponseDto e cobrir GET /api/v1/push/subscriptions (CR-003)`
  - `071dd58` (`AGT-FE-001`) — `fix(frontend): corrige contrato de push em /configuracoes e adiciona fallback de erro no roteador (CR-003)`
  - `f85927a` (`AGT-QA-001`) — `test(e2e): alinhar mock de push subscriptions ao DTO e cobrir regressão de /configuracoes (CR-003)`
- **Evidências dos 4 Portões do CI (`GOV-CI-001`):**
  1. **Documentação:** `python3 scripts/validate-docs.py --strict-approved` → **OK**.
  2. **Qualidade Estática e Build:** `npm run typecheck` (0 erros), `npm run lint` (0 erros/warnings), `npm run build` (SSR Worker + Client bundle) → **OK**.
  3. **Testes Unitários, Componentes e Integração Postgres 16:** `npm run test:unit` (18 arquivos / 80 testes), `npm run test:components` (21 arquivos / 97 testes com `axe-core`), `npm run test:integration` (8 arquivos / 37 testes em PostgreSQL `16-alpine` via Podman) → **OK**.
  4. **E2E Playwright + Acessibilidade:** `npm run test:e2e` em `iphone-390` (`390×844`) e `desktop-1920` (`1920×1080`) → **OK** (`111 passed`, `1 skipped` esperado específico de viewport, `0 failed`, zero violações `axe-core`).
