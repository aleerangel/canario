import { expect, test } from '@playwright/test';
import type { TransactionDto } from '../../src/domain/contracts/transactions';
import {
  assertMinFontSize12px,
  assertNoCriticalOrSeriousA11yViolations,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
} from './helpers/auth-mock';
import {
  assertNoMonetaryEllipsis,
  mockSlice1Api,
  SLICE1_IDS,
} from './helpers/slice1-mock';

test.describe('Extrato Unificado (/extrato — MOD-002, UX-SCR-002)', () => {
  test('renderiza extrato, MonthPicker, busca, Filtros com chips removíveis, paginação por cursor, destaque de pendências e passa axe-core', async ({
    page,
  }, testInfo) => {
    await mockSlice1Api(page, { pageSize: 4 });
    await page.goto('/extrato');

    await expect(page.getByRole('heading', { level: 1, name: 'Extrato' })).toBeVisible();

    // Resumo do recorte filtrado + destaque de pendências/reservas
    await expect(page.getByLabel('Resumo do extrato filtrado')).toBeVisible();
    await expect(page.getByText('Energia Elétrica Enel', { exact: true })).toBeVisible();
    await expect(page.getByText('Internet Fibra Vivo', { exact: true })).toBeVisible();

    // Paginação por cursor ("Carregar mais")
    const loadMoreBtn = page.getByRole('button', { name: 'Carregar mais' });
    await expect(loadMoreBtn).toBeVisible();
    await expect(page.getByText('Aluguel Apartamento', { exact: true })).toBeHidden();

    await loadMoreBtn.click();
    await expect(page.getByText('Aluguel Apartamento', { exact: true })).toBeVisible();
    await expect(page.getByText('Padaria Artesanal', { exact: true })).toBeVisible();
    await expect(loadMoreBtn).toBeHidden();

    // Destaques visuais de status (Atrasada, Pendente, Reservada)
    await expect(page.locator('[data-status="overdue"]')).toHaveCount(1);
    await expect(page.locator('[data-status="pending"]')).toHaveCount(1);
    await expect(page.locator('[data-status="reserved"]')).toHaveCount(1);

    // Invariantes visuais e A11y na tela principal
    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(page, `/extrato (${testInfo.project.name})`);

    // Busca textual
    const searchInput = page.getByLabel('Buscar no extrato');
    await searchInput.fill('Supermercado');
    await expect(page.getByText('Supermercado Pão de Açúcar', { exact: true })).toBeVisible();
    await expect(page.getByText('Aluguel Apartamento', { exact: true })).toBeHidden();
    await page.getByRole('button', { name: 'Limpar busca' }).click();
    await expect(page.getByText('Energia Elétrica Enel', { exact: true })).toBeVisible();

    // Folha de Filtros + chips removíveis
    await page.getByRole('button', { name: 'Abrir filtros' }).click();
    const filtersDialog = page.getByRole('dialog');
    await expect(filtersDialog.getByRole('heading', { name: 'Filtros do extrato' })).toBeVisible();

    await filtersDialog.getByRole('combobox', { name: 'Status' }).click();
    await page.getByRole('option', { name: 'Pendentes' }).click();

    await assertNoHorizontalOverflow(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `FiltersSheet (${testInfo.project.name})`,
    );

    await filtersDialog.getByRole('button', { name: 'Aplicar' }).click();
    await expect(filtersDialog).toBeHidden();

    const activeChip = page.getByRole('button', { name: 'Status: Pendentes' });
    await expect(activeChip).toBeVisible();
    await expect(page.getByText('Supermercado Pão de Açúcar', { exact: true })).toBeHidden();

    // Remove chip e volta a exibir lançamentos consolidados
    await activeChip.click();
    await expect(activeChip).toBeHidden();
    await expect(page.getByText('Supermercado Pão de Açúcar', { exact: true })).toBeVisible();

    // MonthPicker: navega para mês anterior e retorna
    await page.getByRole('button', { name: 'Mês anterior' }).click();
    await expect(page.getByText('Farmácia Mês Anterior', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Próximo mês' }).click();
    await expect(page.getByText('Supermercado Pão de Açúcar', { exact: true })).toBeVisible();
  });

  test('executa modo Selecionar pendentes + BatchActionBar (Reservar e Quitar lote com Idempotency-Key) e exporta PDF client-side', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice1Api(page);
    await page.goto('/extrato');

    await expect(page.getByRole('heading', { level: 1, name: 'Extrato' })).toBeVisible();

    // Exportação PDF client-side (lazy chunk + download)
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar extrato em PDF' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^canario-extrato-\d{4}-\d{2}\.pdf$/);

    // Ativa modo "Selecionar pendentes"
    await page.getByRole('button', { name: 'Selecionar pendentes' }).click();
    await expect(page.getByRole('button', { name: 'Sair da seleção' })).toBeVisible();

    // Seleciona Energia Elétrica Enel e reserva em lote
    await page.getByRole('button', { name: 'Selecionar Energia Elétrica Enel' }).click();

    const batchBar = page.getByRole('region', { name: 'Ações em lote' });
    await expect(batchBar).toBeVisible();
    await expect(batchBar).toContainText('1 selecionada');
    await expect(batchBar).toContainText('R$ 248,90');

    await assertNoHorizontalOverflow(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `BatchActionBar (${testInfo.project.name})`,
    );

    await batchBar.getByRole('button', { name: 'Reservar' }).click();
    await expect(batchBar).toBeHidden();

    const reserveReq = controller
      .getMutations()
      .find(
        (m) =>
          m.pathname === '/api/v1/transactions/batch' &&
          m.body?.action === 'reserve',
      );
    expect(reserveReq).toBeDefined();
    expect(reserveReq?.idempotencyKey).toBeTruthy();
    expect(reserveReq?.body).toMatchObject({
      action: 'reserve',
      transactionIds: [SLICE1_IDS.txPendingEnergy],
      billsPocketAccountId: SLICE1_IDS.billsPocket,
    });

    // Entra novamente no modo de seleção e quita lote de 2 pendentes
    await page.getByRole('button', { name: 'Selecionar pendentes' }).click();
    await page.getByRole('button', { name: 'Selecionar Aluguel Apartamento' }).click();
    await page.getByRole('button', { name: 'Selecionar Internet Fibra Vivo' }).click();

    await expect(batchBar).toBeVisible();
    await expect(batchBar).toContainText('2 selecionadas');
    await batchBar.getByRole('button', { name: 'Quitar lote' }).click();
    await expect(batchBar).toBeHidden();

    const settleReq = controller
      .getMutations()
      .find(
        (m) =>
          m.pathname === '/api/v1/transactions/batch' &&
          m.body?.action === 'settle',
      );
    expect(settleReq).toBeDefined();
    expect(settleReq?.idempotencyKey).toBeTruthy();
    expect(settleReq?.body?.transactionIds).toEqual(
      expect.arrayContaining([SLICE1_IDS.txOverdueRent, SLICE1_IDS.txReservedInternet]),
    );
  });

  test('exibe resumo oficial completo e contador "Exibindo 50 de N lançamentos" com > 50 lançamentos antes de Carregar mais, exporta PDF paginado e passa axe-core (CR-007)', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice1Api(page, {
      pageSize: 50,
      extraTransactions: (currentMonth) => {
        const items: TransactionDto[] = [];
        // 49 despesas na página 1 (dias 10..27) para forçar paginação > 50
        for (let idx = 1; idx <= 49; idx++) {
          const day = String(10 + (idx % 18)).padStart(2, '0');
          const padded = String(idx).padStart(4, '0');
          items.push({
            id: `99999999-9999-4999-8999-00000000${padded}`,
            kind: 'expense',
            direction: 'out',
            scope: 'personal',
            status: 'paid',
            amountCents: 1_500,
            description: `Compra Recorrente #${idx}`,
            notes: null,
            dueDate: `${currentMonth}-${day}`,
            paidDate: `${currentMonth}-${day}`,
            paidAt: `${currentMonth}-${day}T12:00:00.000Z`,
            effectiveDate: `${currentMonth}-${day}`,
            accountId: SLICE1_IDS.operationalAccount,
            categoryId: SLICE1_IDS.catFood,
            transferGroupId: null,
            installmentGroupId: null,
            installmentNumber: null,
            installmentTotal: null,
            reservedAmountCents: 0,
            coverageStatus: 'unreserved',
            version: 1,
            createdAt: `${currentMonth}-${day}T12:00:00.000Z`,
            updatedAt: `${currentMonth}-${day}T12:00:00.000Z`,
          });
        }
        // 1 entrada antiga no dia 01 que cai na página 2 (> 50 itens)
        items.push({
          id: '00000000-0000-4000-8000-000000000001',
          kind: 'income',
          direction: 'in',
          scope: 'business',
          status: 'paid',
          amountCents: 189_263,
          description: 'Honorários Página 2',
          notes: null,
          dueDate: `${currentMonth}-01`,
          paidDate: `${currentMonth}-01`,
          paidAt: `${currentMonth}-01T08:00:00.000Z`,
          effectiveDate: `${currentMonth}-01`,
          accountId: SLICE1_IDS.operationalAccount,
          categoryId: SLICE1_IDS.catSalary,
          transferGroupId: null,
          installmentGroupId: null,
          installmentNumber: null,
          installmentTotal: null,
          reservedAmountCents: 0,
          coverageStatus: 'unreserved',
          version: 1,
          createdAt: `${currentMonth}-01T08:00:00.000Z`,
          updatedAt: `${currentMonth}-01T08:00:00.000Z`,
        });
        return items;
      },
      summaryOverride: {
        consolidated: {
          incomeCents: 458_596,
          expenseCents: 217_406,
          balanceCents: 241_190,
        },
        planned: {
          incomeCents: 458_596,
          expenseCents: 265_000,
          balanceCents: 193_596,
        },
      },
    });

    await page.goto('/extrato');
    await expect(page.getByRole('heading', { level: 1, name: 'Extrato' })).toBeVisible();

    // 1. Antes de "Carregar mais": contador "Exibindo 50 de 56 lançamentos" e resumo oficial completo
    await expect(page.getByText('Exibindo 50 de 56 lançamentos', { exact: true })).toBeVisible();

    const summaryCard = page.getByLabel('Resumo do extrato filtrado');
    await expect(summaryCard).toBeVisible();
    await expect(summaryCard).toContainText('4.585,96');
    await expect(summaryCard).toContainText('2.174,06');
    await expect(summaryCard).toContainText('2.411,90');
    await expect(summaryCard).toContainText('2.650,00');

    const loadMoreBtn = page.getByRole('button', { name: 'Carregar mais' });
    await expect(loadMoreBtn).toBeVisible();
    await expect(page.getByText('Honorários Página 2', { exact: true })).toBeHidden();

    // Invariantes visuais e acessibilidade WCAG 2.1 AA em 390x844 e 1920x1080
    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/extrato CR-007 >50 (${testInfo.project.name})`,
    );

    // 2. Exportação PDF enquanto hasNextPage=true deve paginar via cursor para coletar 100% do recorte
    const requestsBeforePdf = controller.getTransactionsRequests().length;
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar extrato em PDF' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^canario-extrato-\d{4}-\d{2}\.pdf$/);

    const pdfRequests = controller.getTransactionsRequests().slice(requestsBeforePdf);
    expect(pdfRequests.some((search) => search.includes('cursor='))).toBe(true);

    // 3. Ao clicar em "Carregar mais", exibe página 2, atualiza contador para "56 lançamentos" e mantém resumo idêntico
    await loadMoreBtn.click();
    await expect(page.getByText('Honorários Página 2', { exact: true })).toBeVisible();
    await expect(loadMoreBtn).toBeHidden();
    await expect(page.getByText('56 lançamentos', { exact: true })).toBeVisible();
    await expect(summaryCard).toContainText('4.585,96');
    await expect(summaryCard).toContainText('2.174,06');
    await expect(summaryCard).toContainText('2.411,90');
  });
});

test.describe('Fluxo Único de Lançamento (TransactionSheet — REQ-005, UX-FLOW-001)', () => {
  test('abre via "+" global e via /extrato, usa MoneyInput em centavos fixos, campos secundários recolhidos, trava duplo clique <= 50ms e Escape seguro', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice1Api(page, {
      transactionCreateDelayMs: 350,
    });
    await page.goto('/extrato');
    await expect(page.getByRole('heading', { level: 1, name: 'Extrato' })).toBeVisible();

    const isMobile = testInfo.project.name === 'iphone-390';

    // 1. Abertura via "+" global -> Despesa -> cancelamento seguro via Escape sem efeito colateral
    if (isMobile) {
      await page.getByRole('button', { name: 'Nova ação rápida' }).click();
    } else {
      await page.getByRole('button', { name: 'Ação rápida' }).click();
    }
    const quickDialog = page.getByRole('dialog');
    await expect(quickDialog).toBeVisible();
    await quickDialog.getByRole('button', { name: /Despesa/i }).click();

    const txDialog = page.getByRole('dialog');
    await expect(txDialog.getByRole('heading', { name: 'Novo lançamento' })).toBeVisible();

    // Campo secundário "+ Observação" recolhido por padrão
    await expect(txDialog.getByRole('button', { name: '+ Observação' })).toBeVisible();
    await expect(txDialog.getByLabel('Observação')).toBeHidden();

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `TransactionSheet via + (${testInfo.project.name})`,
    );

    // Escape fecha sem disparar mutação
    await page.keyboard.press('Escape');
    await expect(txDialog).toBeHidden();
    expect(
      controller.getMutations().filter((m) => m.pathname === '/api/v1/transactions'),
    ).toHaveLength(0);

    // 2. Abertura via botão "Novo" em /extrato, preenchimento MoneyInput em centavos fixos + expansão de Observação + trava de duplo clique <= 50 ms
    await page.getByRole('button', { name: 'Novo lançamento' }).click();
    await expect(txDialog.getByRole('heading', { name: 'Novo lançamento' })).toBeVisible();

    const moneyInput = txDialog.getByLabel('Valor');
    await moneyInput.click();
    await moneyInput.fill('4590'); // R$ 45,90 (prefixo R$ renderizado no container)
    await expect(moneyInput).toHaveValue('45,90');

    await txDialog.getByLabel('Descrição').fill('Almoço Executivo');
    await txDialog.getByRole('button', { name: '+ Observação' }).click();
    await expect(txDialog.getByLabel('Observação')).toBeVisible();
    await txDialog.getByLabel('Observação').fill('Nota fiscal guardada');

    const saveBtn = txDialog.getByRole('button', { name: 'Salvar' });

    // Mede trava de duplo clique <= 50ms no primeiro clique + tenta segundo clique imediato
    const lockLatencyMs = await saveBtn.evaluate((btn) => {
      const start = performance.now();
      (btn as HTMLButtonElement).click();
      // Segundo clique imediato antes da resposta (350ms)
      (btn as HTMLButtonElement).click();
      return performance.now() - start;
    });

    // Verifica feedback imediato e bloqueio do botão enquanto a mutação (350ms) está em andamento
    await expect(txDialog.getByRole('button', { name: 'Salvando…' })).toBeDisabled();
    expect(lockLatencyMs).toBeLessThanOrEqual(50);

    // Aguarda conclusão e fechamento da folha
    await expect(txDialog).toBeHidden();
    await expect(page.getByText('Almoço Executivo', { exact: true })).toBeVisible();

    // Garante que apenas 1 POST /api/v1/transactions foi enviado (idempotência + trava)
    const createRequests = controller
      .getMutations()
      .filter((m) => m.method === 'POST' && m.pathname === '/api/v1/transactions');
    expect(createRequests).toHaveLength(1);
    expect(createRequests[0]?.idempotencyKey).toBeTruthy();
    expect(createRequests[0]?.body).toMatchObject({
      kind: 'expense',
      amountCents: 4590,
      description: 'Almoço Executivo',
      notes: 'Nota fiscal guardada',
    });
  });
});
