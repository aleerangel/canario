import { expect, test } from '@playwright/test';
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
