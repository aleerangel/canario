import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { addDaysToIsoDate } from '../../src/domain/date';
import { formatIsoDateShort } from '../../src/web/lib/format';
import {
  assertMinFontSize12px,
  assertNoCriticalOrSeriousA11yViolations,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
} from './helpers/auth-mock';
import { assertNoMonetaryEllipsis } from './helpers/slice1-mock';
import { mockSlice2DashboardApi, SLICE2_IDS } from './helpers/slice2-mock';

test.describe('Painel Principal (/painel — SLICE-2-QA, UX-SCR-001, BR-005, REQ-003/004/016)', () => {
  test('cenário saudável do Card Livre para Gastar, curva SVG 60d, folha de detalhamento, layout responsivo e invariantes WCAG/visuais', async ({
    page,
  }, testInfo) => {
    await mockSlice2DashboardApi(page, { scenario: 'healthy' });
    await page.goto('/painel');

    await expect(page.getByRole('heading', { level: 1, name: 'Painel' })).toBeVisible();

    // 1. Card Livre para gastar (cenário saudável: Operacional R$ 6.500,00 - A vencer R$ 2.045,50 = R$ 4.454,50)
    const liquidityTrigger = page.getByRole('button', {
      name: /Livre para gastar/i,
    });
    await expect(liquidityTrigger).toBeVisible();
    await expect(liquidityTrigger).toContainText('Livre para gastar');
    await expect(liquidityTrigger).toContainText('Próx. 60 dias');
    await expect(liquidityTrigger).toContainText('R$ 4.454,50');
    await expect(liquidityTrigger).toContainText('Operacional');
    await expect(liquidityTrigger).toContainText('R$ 6.500,00');
    await expect(liquidityTrigger).toContainText('A vencer');
    await expect(liquidityTrigger).toContainText('R$ 2.045,50');

    // Curva SVG 60 dias com traçado contínuo e marcador do vale mínimo
    const curveSvg = liquidityTrigger.locator('svg').last();
    await expect(curveSvg).toBeVisible();
    await expect(curveSvg.locator('path')).toHaveCount(2);
    await expect(curveSvg.locator('circle')).toHaveCount(1);

    // Wallet em estado vazio discreto (Fatia 3 ainda não entregue)
    const walletSection = page.getByLabel('Wallet de cartões de crédito');
    await expect(walletSection).toBeVisible();
    await expect(walletSection).toContainText('Nenhum cartão cadastrado');

    // Verifica ordem visual no mobile (Wallet abaixo do Resumo Mensal e acima de Por categoria)
    // e grid de 2 colunas no desktop (Wallet à direita do Livre para gastar)
    const summaryBox = await page.getByLabel('Resumo mensal').boundingBox();
    const walletBox = await walletSection.boundingBox();
    const categoryBox = await page.getByLabel('Por categoria').boundingBox();
    expect(summaryBox).not.toBeNull();
    expect(walletBox).not.toBeNull();
    expect(categoryBox).not.toBeNull();

    if (testInfo.project.name === 'iphone-390') {
      expect(walletBox!.y).toBeGreaterThan(summaryBox!.y);
      expect(categoryBox!.y).toBeGreaterThan(walletBox!.y);
    } else {
      expect(walletBox!.x).toBeGreaterThan(summaryBox!.x);
    }

    // Pílula Retrospectiva não aparece no mês atual e aparece ao navegar para mês anterior fechado
    await expect(page.getByRole('button', { name: 'Retrospectiva' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Mês anterior' }).click();
    await expect(page.getByRole('button', { name: 'Retrospectiva' })).toBeVisible();
    await page.getByRole('button', { name: 'Próximo mês' }).click();
    await expect(page.getByRole('button', { name: 'Retrospectiva' })).toHaveCount(0);

    // Abre folha de detalhamento 60 dias e fecha com Escape sem efeitos colaterais
    await liquidityTrigger.click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('Projeção sequencial · 60 dias');
    await expect(sheet).toContainText('R$ 6.500,00');
    await expect(sheet).toContainText('R$ 2.045,50');
    await expect(sheet).toContainText('R$ 4.454,50');
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/painel folha projeção 60d (${testInfo.project.name})`,
    );
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    // Invariantes visuais e WCAG 2.1 AA
    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/painel saudável (${testInfo.project.name})`,
    );
  });

  test('cenário de déficit/gargalo futuro no Livre para Gastar exibe R$ 0,00, badge Déficit e passa axe-core', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice2DashboardApi(page, { scenario: 'deficit' });
    await page.goto('/painel');

    const bottleneckDate = addDaysToIsoDate(controller.getReferenceDate(), 14);
    const expectedDateLabel = formatIsoDateShort(bottleneckDate);

    const liquidityTrigger = page.getByRole('button', {
      name: /Livre para gastar/i,
    });
    await expect(liquidityTrigger).toBeVisible();
    await expect(liquidityTrigger).toContainText(`Déficit -R$ 1.650,00 · ${expectedDateLabel}`);
    await expect(liquidityTrigger).toContainText('R$ 0,00');
    await expect(liquidityTrigger).toContainText('R$ 1.200,00');
    await expect(liquidityTrigger).toContainText('R$ 2.850,00');

    // Abre folha de detalhamento e valida destaque de Gargalo e déficit
    await liquidityTrigger.click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('Déficit no vale mínimo');
    await expect(sheet).toContainText('-R$ 1.650,00');
    await expect(sheet).toContainText('Gargalo');
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/painel déficit (${testInfo.project.name})`,
    );
  });

  test('Card Retrátil de Pendências (REQ-016): expande/retrai, quita com trava de duplo clique, atualiza totais e oculta quando zerado', async ({
    page,
  }) => {
    const controller = await mockSlice2DashboardApi(page, {
      scenario: 'healthy',
      settleDelayMs: 220,
    });
    await page.goto('/painel');

    const pendingCard = page.getByLabel('Pendências de hoje e atrasadas');
    await expect(pendingCard).toBeVisible();
    await expect(pendingCard).toContainText('2 pendências');
    await expect(pendingCard).toContainText('1 atrasada');
    await expect(pendingCard).toContainText('Energia Elétrica');
    await expect(pendingCard).toContainText('Atrasada');
    await expect(pendingCard).toContainText('Consultoria Mensal');

    // Retrai e expande via cabeçalho
    const toggleBtn = pendingCard.getByRole('button', { name: /2 pendências/i });
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(pendingCard.getByRole('button', { name: 'Pagar Energia Elétrica' })).toHaveCount(0);

    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    // Quitação de despesa atrasada com duplo clique rápido -> apenas 1 requisição + Idempotency-Key
    const payBtn = pendingCard.getByRole('button', { name: 'Pagar Energia Elétrica' });
    await payBtn.evaluate((el) => {
      (el as HTMLButtonElement).click();
      (el as HTMLButtonElement).click();
    });

    // Toast de confirmação + atualização imediata (resta 1 pendência sem subtítulo de atrasadas)
    await expect(page.getByRole('status').filter({ hasText: /Energia Elétrica pago em Itaú Conta/i })).toBeVisible();
    await expect(pendingCard).toContainText('1 pendência');
    await expect(pendingCard).not.toContainText('atrasada');

    const settleCalls = controller
      .getMutations()
      .filter((m) => m.pathname.endsWith('/settle'));
    expect(settleCalls).toHaveLength(1);
    expect(settleCalls[0]?.idempotencyKey).toBeTruthy();

    // Confirma atualização imediata do Resumo Mensal (Despesas subiu R$ 245,50: R$ 4.400,00 -> R$ 4.645,50)
    await expect(page.getByLabel('Resumo mensal')).toContainText('R$ 4.645,50');

    // Quita a segunda pendência (entrada: Receber) -> Card de Pendências desaparece por completo
    const receiveBtn = pendingCard.getByRole('button', { name: 'Receber Consultoria Mensal' });
    await receiveBtn.click();

    await expect(
      page.getByRole('status').filter({ hasText: /Consultoria Mensal recebido em Itaú Conta/i }),
    ).toBeVisible();
    await expect(page.getByLabel('Pendências de hoje e atrasadas')).toHaveCount(0);
    // Entradas consolidadas subiram R$ 1.500,00 (R$ 9.000,00 -> R$ 10.500,00)
    await expect(page.getByLabel('Resumo mensal')).toContainText('R$ 10.500,00');
  });

  test('Filtro de Escopo (Todos | Pessoal | Comercial): mantém Livre para gastar e Pendências globais enquanto reage nos blocos filtráveis', async ({
    page,
  }) => {
    const controller = await mockSlice2DashboardApi(page, { scenario: 'healthy' });
    await page.goto('/painel');

    const liquidityTrigger = page.getByRole('button', {
      name: /Livre para gastar/i,
    });
    const pendingCard = page.getByLabel('Pendências de hoje e atrasadas');
    const summaryCard = page.getByLabel('Resumo mensal');
    const categoryCard = page.getByLabel('Por categoria');
    const radarCard = page.getByLabel('Radar de próximos vencimentos');

    // Estado inicial: Todos
    await expect(liquidityTrigger).toContainText('R$ 4.454,50');
    await expect(pendingCard).toContainText('2 pendências');
    await expect(summaryCard).toContainText('R$ 9.000,00');
    await expect(categoryCard).toContainText('Moradia');
    await expect(categoryCard).toContainText('Operação Comercial');
    await expect(radarCard).toContainText('Plano de Saúde');
    await expect(radarCard).toContainText('Hospedagem Servidor');

    // Alterna para Pessoal
    await page.getByRole('radio', { name: 'Pessoal' }).click();
    await expect(summaryCard).toContainText('R$ 6.000,00');
    await expect(categoryCard).toContainText('Moradia');
    await expect(categoryCard).not.toContainText('Operação Comercial');
    await expect(radarCard).toContainText('Plano de Saúde');
    await expect(radarCard).not.toContainText('Hospedagem Servidor');
    // Globais permanecem inalterados
    await expect(liquidityTrigger).toContainText('R$ 4.454,50');
    await expect(pendingCard).toContainText('2 pendências');

    // Alterna para Comercial
    await page.getByRole('radio', { name: 'Comercial' }).click();
    await expect(summaryCard).toContainText('R$ 3.000,00');
    await expect(categoryCard).toContainText('Operação Comercial');
    await expect(categoryCard).not.toContainText('Moradia');
    await expect(radarCard).toContainText('Hospedagem Servidor');
    await expect(radarCard).not.toContainText('Plano de Saúde');
    // Globais permanecem inalterados
    await expect(liquidityTrigger).toContainText('R$ 4.454,50');
    await expect(pendingCard).toContainText('2 pendências');

    expect(controller.getDashboardRequests().some((r) => r.scope === 'personal')).toBe(true);
    expect(controller.getDashboardRequests().some((r) => r.scope === 'business')).toBe(true);
  });

  test('Por Categoria (Despesas | Entradas) e Evolução Mensal (6m | 12m) alternam consistentemente com teclado e clique', async ({
    page,
  }) => {
    const controller = await mockSlice2DashboardApi(page, { scenario: 'healthy' });
    await page.goto('/painel');

    const categoryCard = page.getByLabel('Por categoria');
    await expect(categoryCard).toContainText('Moradia');
    await expect(categoryCard).toContainText('Prev. R$ 3.200,00');
    await expect(categoryCard.getByRole('button', { name: 'Ver tetos →' })).toBeVisible();

    // Alterna para Entradas
    await categoryCard.getByRole('radio', { name: 'Entradas' }).click();
    await expect(categoryCard).toContainText('Salário');
    await expect(categoryCard).toContainText('Serviços');
    await expect(categoryCard).toContainText('Prev. R$ 4.500,00');
    await expect(categoryCard.getByRole('button', { name: 'Ver tetos →' })).toHaveCount(0);

    // Evolução Mensal: 6m padrão -> 12m
    const evolutionCard = page.getByLabel('Evolução mensal');
    await expect(
      evolutionCard.getByRole('img', {
        name: 'Gráfico de evolução mensal de entradas, despesas e balanço',
      }),
    ).toBeVisible();
    await expect(evolutionCard.locator('button[aria-pressed]')).toHaveCount(6);

    await evolutionCard.getByRole('radio', { name: '12m' }).click();
    await expect(evolutionCard.locator('button[aria-pressed]')).toHaveCount(12);
    expect(controller.getDashboardRequests().some((r) => r.evolutionMonths === '12')).toBe(true);

    // Seleciona primeiro mês via teclado (Enter) e verifica atualização do resumo acessível
    const firstMonthBtn = evolutionCard.locator('button[aria-pressed]').first();
    await firstMonthBtn.focus();
    await page.keyboard.press('Enter');
    await expect(firstMonthBtn).toHaveAttribute('aria-pressed', 'true');
  });

  test('Radar de Próximos Vencimentos: exibe badges de cobertura, entra em modo Selecionar e executa Reservar e Quitar lote', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice2DashboardApi(page, {
      scenario: 'healthy',
      batchDelayMs: 120,
    });
    await page.goto('/painel');

    const radarCard = page.getByLabel('Radar de próximos vencimentos');
    await expect(radarCard).toContainText('Internet Fibra');
    await expect(radarCard).toContainText('Reservada');
    await expect(radarCard).toContainText('Aluguel Apartamento');
    await expect(radarCard).toContainText('50% reservada');
    await expect(radarCard).toContainText('Plano de Saúde');
    await expect(radarCard).toContainText('Descoberta');

    // Entra no modo Selecionar
    await radarCard.getByRole('button', { name: 'Selecionar' }).click();
    await expect(radarCard.getByRole('button', { name: 'Cancelar' })).toBeVisible();

    // Seleciona Plano de Saúde (R$ 450,00) e executa Reservar em lote
    await radarCard.getByRole('checkbox', { name: 'Selecionar Plano de Saúde' }).click();
    const batchBar = page.getByRole('region', { name: /Ações em lote/i });
    await expect(batchBar).toBeVisible();
    await expect(batchBar).toContainText('R$ 450,00');

    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/painel radar seleção em lote (${testInfo.project.name})`,
    );

    await batchBar.getByRole('button', { name: 'Reservar' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: /1 vencimento reservado na Caixinha de Contas/i }),
    ).toBeVisible();

    const reserveCall = controller
      .getMutations()
      .find((m) => m.pathname.endsWith('/transactions/batch') && m.body?.action === 'reserve');
    expect(reserveCall).toBeDefined();
    expect(reserveCall?.idempotencyKey).toBeTruthy();
    expect(reserveCall?.body?.billsPocketAccountId).toBe(SLICE2_IDS.billsPocket);

    // Após reservar R$ 450,00, A vencer cai de R$ 2.045,50 para R$ 1.595,50 e Livre sobe para R$ 4.904,50
    const liquidityTrigger = page.getByRole('button', {
      name: /Livre para gastar/i,
    });
    await expect(liquidityTrigger).toContainText('R$ 4.904,50');
    await expect(liquidityTrigger).toContainText('R$ 1.595,50');

    // Agora entra em Selecionar novamente e executa Quitar lote em Hospedagem Servidor (R$ 350,00)
    await radarCard.getByRole('button', { name: 'Selecionar' }).click();
    await radarCard.getByRole('checkbox', { name: 'Selecionar Hospedagem Servidor' }).click();
    await batchBar.getByRole('button', { name: 'Quitar lote' }).click();

    await expect(
      page.getByRole('status').filter({ hasText: /1 vencimento quitado em lote/i }),
    ).toBeVisible();
    await expect(radarCard).not.toContainText('Hospedagem Servidor');

    const settleBatchCall = controller
      .getMutations()
      .find((m) => m.pathname.endsWith('/transactions/batch') && m.body?.action === 'settle');
    expect(settleBatchCall).toBeDefined();
    expect(settleBatchCall?.idempotencyKey).toBeTruthy();
  });

  test('CR-014: Radar seleciona fatura de cartão + despesa sem rótulo visível duplicado, reserva e quita em lote atualizando Radar, Wallet e Livre para Gastar', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice2DashboardApi(page, {
      scenario: 'healthy',
      includeRadarInvoice: true,
      batchDelayMs: 100,
    });
    await page.goto('/painel');

    const radarCard = page.getByLabel('Radar de próximos vencimentos');
    const walletSection = page.getByLabel('Wallet de cartões de crédito');
    const liquidityTrigger = page.getByRole('button', { name: /Livre para gastar/i });

    // Estado inicial com Fatura Nubank (R$ 800,00) incluída no Radar e na Wallet
    await expect(radarCard).toContainText('Fatura Nubank (2027-01)');
    await expect(radarCard).toContainText('R$ 800,00');
    await expect(walletSection).toContainText('Nubank');
    await expect(walletSection).toContainText('R$ 800,00');
    await expect(liquidityTrigger).toContainText('R$ 3.654,50');
    await expect(liquidityTrigger).toContainText('R$ 2.845,50');

    // Ativa modo Selecionar no Radar
    await radarCard.getByRole('button', { name: 'Selecionar' }).click();
    await expect(radarCard.getByRole('button', { name: 'Cancelar' })).toBeVisible();

    // Tanto despesas quanto faturas exibem checkbox acessível
    const invoiceCheckbox = radarCard.getByRole('checkbox', {
      name: 'Selecionar Fatura Nubank (2027-01)',
    });
    const expenseCheckbox = radarCard.getByRole('checkbox', {
      name: 'Selecionar Plano de Saúde',
    });
    await expect(invoiceCheckbox).toBeVisible();
    await expect(expenseCheckbox).toBeVisible();

    // Verifica que o texto "Selecionar <Nome>" está visualmente oculto (sr-only) e não duplica o título na tela
    const labelMetrics = await radarCard.locator('label').evaluateAll((labels) =>
      labels
        .filter((el) => (el.textContent ?? '').trim().startsWith('Selecionar '))
        .map((el) => {
          const rect = el.getBoundingClientRect();
          const style = window.getComputedStyle(el);
          return {
            text: (el.textContent ?? '').trim(),
            width: rect.width,
            height: rect.height,
            overflow: style.overflow,
            position: style.position,
          };
        }),
    );
    expect(labelMetrics.length).toBeGreaterThanOrEqual(2);
    for (const metric of labelMetrics) {
      expect(
        metric.width <= 1 && metric.height <= 1 && metric.overflow === 'hidden',
        `Rótulo do checkbox "${metric.text}" deve permanecer sr-only (não visível na tela): ${JSON.stringify(metric)}`,
      ).toBe(true);
    }

    // Clicar na linha da fatura em modo seleção alterna seleção SEM redirecionar para /carteira/cartoes
    await radarCard
      .getByRole('button', { name: 'Alternar seleção: Fatura Nubank (2027-01)' })
      .click();
    await expect(page).toHaveURL(/\/painel/);
    await expect(invoiceCheckbox).toHaveAttribute('aria-checked', 'true');

    // Seleciona também a despesa Plano de Saúde (R$ 450,00) -> 2 selecionados, R$ 1.250,00
    await expenseCheckbox.click();
    await expect(expenseCheckbox).toHaveAttribute('aria-checked', 'true');

    const batchBar = page.getByRole('region', { name: /Ações em lote/i });
    await expect(batchBar).toBeVisible();
    await expect(batchBar).toContainText('2 selecionadas');
    await expect(batchBar).toContainText('R$ 1.250,00');

    // Auditoria visual e WCAG 2.1 AA no estado de seleção ativa do Radar
    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/painel radar CR-014 seleção ativa (${testInfo.project.name})`,
    );

    const axeResults = await new AxeBuilder({ page })
      .withRules(['label-content-name-mismatch'])
      .analyze();
    expect(
      axeResults.violations,
      `Violação label-content-name-mismatch detectada no Radar (${testInfo.project.name}): ${JSON.stringify(axeResults.violations)}`,
    ).toEqual([]);

    // No mobile 390x844, verifica alvos de toque >= 44x44px no estado de seleção ativa
    if (testInfo.project.name === 'iphone-390') {
      const mobileSelectionControls = [
        {
          label: 'Cancelar (Radar)',
          locator: radarCard.getByRole('button', { name: 'Cancelar' }),
        },
        {
          label: 'Reservar (BatchActionBar)',
          locator: batchBar.getByRole('button', { name: 'Reservar' }),
        },
        {
          label: 'Quitar lote (BatchActionBar)',
          locator: batchBar.getByRole('button', { name: 'Quitar lote' }),
        },
        {
          label: 'Linha Fatura Nubank (2027-01)',
          locator: radarCard
            .getByRole('button', { name: /Fatura Nubank \(2027-01\)/i })
            .first(),
        },
      ];
      for (const control of mobileSelectionControls) {
        const box = await control.locator.boundingBox();
        expect(box, `Controle "${control.label}" deve estar visível`).not.toBeNull();
        expect(
          box!.height,
          `Altura de "${control.label}" deve ser >= 44px no mobile`,
        ).toBeGreaterThanOrEqual(44);
        expect(
          box!.width,
          `Largura de "${control.label}" deve ser >= 44px no mobile`,
        ).toBeGreaterThanOrEqual(44);
      }
    }

    // 1. Aciona Reservar em lote (fatura + despesa)
    await batchBar.getByRole('button', { name: 'Reservar' }).click();
    await expect(
      page
        .getByRole('status')
        .filter({ hasText: /2 vencimentos reservados na Caixinha de Contas/i }),
    ).toBeVisible();

    const reserveCall = controller
      .getMutations()
      .find((m) => m.pathname.endsWith('/transactions/batch') && m.body?.action === 'reserve');
    expect(reserveCall).toBeDefined();
    expect(reserveCall?.idempotencyKey).toBeTruthy();
    expect(reserveCall?.body?.transactionIds).toEqual([SLICE2_IDS.radarUncoveredPersonal]);
    expect(reserveCall?.body?.invoiceIds).toEqual([SLICE2_IDS.radarInvoiceNubank]);
    expect(reserveCall?.body?.billsPocketAccountId).toBe(SLICE2_IDS.billsPocket);

    // Verifica atualização em tempo real: Radar, Wallet e Livre para Gastar
    await expect(walletSection).toContainText('Reservada');
    await expect(liquidityTrigger).toContainText('R$ 4.904,50');
    await expect(liquidityTrigger).toContainText('R$ 1.595,50');

    // 2. Reativa modo Selecionar e executa Quitar lote (Fatura Nubank R$ 800 + Hospedagem Servidor R$ 350)
    await radarCard.getByRole('button', { name: 'Selecionar' }).click();
    await radarCard
      .getByRole('button', { name: 'Alternar seleção: Fatura Nubank (2027-01)' })
      .click();
    await radarCard.getByRole('checkbox', { name: 'Selecionar Hospedagem Servidor' }).click();
    await expect(batchBar).toContainText('2 selecionadas');
    await expect(batchBar).toContainText('R$ 1.150,00');

    await batchBar.getByRole('button', { name: 'Quitar lote' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: /2 vencimentos quitados em lote/i }),
    ).toBeVisible();

    const settleCall = controller
      .getMutations()
      .find((m) => m.pathname.endsWith('/transactions/batch') && m.body?.action === 'settle');
    expect(settleCall).toBeDefined();
    expect(settleCall?.idempotencyKey).toBeTruthy();
    expect(settleCall?.body?.transactionIds).toEqual([SLICE2_IDS.radarUncoveredBusiness]);
    expect(settleCall?.body?.invoiceIds).toEqual([SLICE2_IDS.radarInvoiceNubank]);

    // Verifica atualização em tempo real após Quitar lote: Radar, Wallet e Livre para Gastar
    await expect(radarCard).not.toContainText('Fatura Nubank (2027-01)');
    await expect(radarCard).not.toContainText('Hospedagem Servidor');
    await expect(walletSection).toContainText('R$ 0,00');
    await expect(walletSection).toContainText('Paga');
    await expect(liquidityTrigger).toContainText('R$ 5.350,00');
    await expect(liquidityTrigger).toContainText('R$ 1.245,50');
    await expect(liquidityTrigger).toContainText('R$ 4.104,50');
  });

  test('estados transversais (erro com Tentar novamente e vazio com CTA) e auditoria de alvos de toque mobile', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice2DashboardApi(page, {
      scenario: 'error',
    });
    await page.goto('/painel');

    // Estado de erro confirma que nenhum saldo foi alterado e oferece Tentar novamente
    await expect(page.getByText('Não foi possível carregar o painel')).toBeVisible();
    await expect(page.getByText(/Nenhum saldo foi alterado/i)).toBeVisible();
    controller.setScenario('healthy');
    await page.getByRole('button', { name: 'Tentar novamente' }).click();

    // Recupera para o estado normal
    await expect(
      page.getByRole('button', { name: /Livre para gastar — abrir projeção de 60 dias/i }),
    ).toBeVisible();

    // No viewport mobile (390x844), verifica alvos de toque mínimos >= 44px em controles principais
    if (testInfo.project.name === 'iphone-390') {
      const keyControls = [
        { label: 'Mês anterior', locator: page.getByRole('button', { name: 'Mês anterior' }) },
        { label: 'Próximo mês', locator: page.getByRole('button', { name: 'Próximo mês' }) },
        {
          label: 'Pagar Energia Elétrica',
          locator: page.getByRole('button', { name: 'Pagar Energia Elétrica' }),
        },
        {
          label: 'Selecionar (Radar)',
          locator: page.getByLabel('Radar de próximos vencimentos').getByRole('button', {
            name: 'Selecionar',
          }),
        },
        {
          label: 'Ver tetos →',
          locator: page.getByRole('button', { name: 'Ver tetos →' }),
        },
        {
          label: 'Ver faturas',
          locator: page.getByRole('button', { name: 'Ver faturas' }),
        },
      ];

      const tooSmall: Array<{ label: string; width: number; height: number }> = [];
      for (const control of keyControls) {
        const box = await control.locator.boundingBox();
        expect(box, `Controle "${control.label}" deve estar visível`).not.toBeNull();
        if (box!.height < 44 || box!.width < 44) {
          tooSmall.push({
            label: control.label,
            width: Math.round(box!.width),
            height: Math.round(box!.height),
          });
        }
      }

      expect(
        tooSmall,
        `Alvos de toque mobile menores que 44×44px detectados (DS-A11Y-001 / DS-TOK-007): ${JSON.stringify(tooSmall)}`,
      ).toEqual([]);
    }
  });

  test('estado vazio exibe CTA primário "Criar primeiro lançamento" sem violações WCAG', async ({
    page,
  }, testInfo) => {
    await mockSlice2DashboardApi(page, { scenario: 'empty' });
    await page.goto('/painel');

    await expect(page.getByText('Seu painel começa aqui')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Criar primeiro lançamento' }),
    ).toBeVisible();

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `/painel vazio (${testInfo.project.name})`,
    );
  });
});
