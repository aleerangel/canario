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

test.describe('Carteira & Patrimônio (/carteira — MOD-003, UX-SCR-003)', () => {
  test('exibe Patrimônio Consolidado, alterna 6m | 12m, exibe Metas (ProgressRing + CDI) e passa invariantes visuais e axe-core', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice1Api(page);
    await page.goto('/carteira');

    await expect(page.getByRole('heading', { level: 1, name: 'Carteira' })).toBeVisible();

    // Patrimônio consolidado + decomposição por papel
    const patrimonyCard = page.getByLabel('Patrimônio consolidado');
    await expect(patrimonyCard).toBeVisible();
    await expect(patrimonyCard).toContainText('R$ 48.500,00');
    await expect(patrimonyCard).toContainText('Operacional');
    await expect(patrimonyCard).toContainText('Caixinha de Contas');
    await expect(patrimonyCard).toContainText('Reserva Emerg.');
    await expect(patrimonyCard).toContainText('Metas');

    // Alternância 6m | 12m na Evolução Patrimonial
    const chart = page.getByRole('img', { name: 'Gráfico de evolução patrimonial' });
    await expect(chart).toBeVisible();
    await expect(chart.locator('rect')).toHaveCount(6);

    await page.getByRole('radio', { name: '12m' }).click();
    await expect(chart.locator('rect')).toHaveCount(12);
    expect(controller.getWalletRequests()).toContain('?evolutionMonths=12');

    // Caixinha de Meta (ProgressRing + CDI + projeção) e Reserva de Emergência
    const pocketsCard = page.getByLabel('Reserva de emergência e caixinhas de meta');
    await expect(pocketsCard).toContainText('CDI 14,15% a.a.');
    await expect(pocketsCard).toContainText('Reserva de Emergência');
    await expect(pocketsCard).toContainText('Cobertura: 5 meses (meta 6m)');
    await expect(pocketsCard).toContainText('Viagem Japão');
    await expect(pocketsCard).toContainText('105% CDI');
    await expect(pocketsCard).toContainText('+R$ 2.206,80');
    await expect(pocketsCard).toContainText('R$ 1.300,00/mês');
    await expect(page.getByRole('progressbar', { name: 'Progresso de Viagem Japão' })).toBeVisible();

    // Invariantes visuais e acessibilidade (DS-001 / DS-002)
    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertNoCriticalOrSeriousA11yViolations(page, `/carteira (${testInfo.project.name})`);
  });

  test('executa Bater Saldo em Conta Operacional e Transferência Atômica preservando o patrimônio', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice1Api(page);
    await page.goto('/carteira');

    await expect(page.getByRole('heading', { level: 1, name: 'Carteira' })).toBeVisible();

    // Abre ações da conta operacional e entra em Bater Saldo
    await page.getByRole('button', { name: /Abrir ações de Itaú Conta/i }).click();
    const actionsDialog = page.getByRole('dialog');
    await expect(actionsDialog).toBeVisible();
    await actionsDialog.getByRole('button', { name: 'Bater saldo' }).click();

    const reconcileDialog = page.getByRole('dialog');
    await expect(reconcileDialog.getByRole('heading', { name: 'Bater saldo' })).toBeVisible();
    // Preview de pendências abertas nesta conta
    await expect(reconcileDialog).toContainText('Aluguel Apartamento');

    const bankInput = reconcileDialog.getByLabel('Saldo real no banco agora');
    await bankInput.click();
    await bankInput.fill('600000'); // R$ 6.000,00 (+R$ 500,00 de ajuste)
    await expect(reconcileDialog).toContainText('+R$ 500,00');

    await assertNoHorizontalOverflow(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `ReconcileSheet (${testInfo.project.name})`,
    );

    await reconcileDialog.getByRole('button', { name: 'Confirmar ajuste' }).click();
    await expect(reconcileDialog).toBeHidden();

    // Saldo operacional atualizado de R$ 5.500,00 para R$ 6.000,00 e patrimônio para R$ 49.000,00
    await expect(page.getByLabel('Contas operacionais')).toContainText('R$ 6.000,00');
    await expect(page.getByLabel('Patrimônio consolidado')).toContainText('R$ 49.000,00');

    // Transferência atômica: transfere R$ 1.000,00 de Itaú Conta para Caixinha de Contas
    await page.getByRole('button', { name: 'Transferir' }).first().click();
    const transferDialog = page.getByRole('dialog');
    await expect(
      transferDialog.getByRole('heading', { name: 'Transferir entre contas' }),
    ).toBeVisible();

    const transferAmount = transferDialog.getByLabel('Valor');
    await transferAmount.click();
    await transferAmount.fill('100000'); // R$ 1.000,00

    await transferDialog.getByRole('button', { name: 'Transferir' }).click();
    await expect(transferDialog).toBeHidden();

    // Itaú cai para R$ 5.000,00; Caixinha sobe para R$ 6.000,00; patrimônio total permanece R$ 49.000,00
    await expect(page.getByLabel('Contas operacionais')).toContainText('R$ 5.000,00');
    await expect(page.getByLabel('Caixinha de Contas', { exact: true })).toContainText(
      'R$ 6.000,00',
    );
    await expect(page.getByLabel('Patrimônio consolidado')).toContainText('R$ 49.000,00');

    const transferMutation = controller
      .getMutations()
      .find((m) => m.pathname === '/api/v1/transfers');
    expect(transferMutation).toBeDefined();
    expect(transferMutation?.idempotencyKey).toBeTruthy();
  });

  test('exibe Caixinha de Contas (livre/reservado) e bloqueia saque acima do saldo livre (POCKET_INSUFFICIENT_FREE_BALANCE)', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice1Api(page);
    await page.goto('/carteira');

    const billsCard = page.getByLabel('Caixinha de Contas', { exact: true });
    await expect(billsCard).toBeVisible();
    await expect(billsCard).toContainText('R$ 5.000,00');
    await expect(billsCard).toContainText('Reservado');
    await expect(billsCard).toContainText('R$ 3.500,00');
    await expect(billsCard).toContainText('Livre para sacar');
    await expect(billsCard).toContainText('R$ 1.500,00');

    // Tenta sacar R$ 2.000,00 (acima dos R$ 1.500,00 livres)
    await billsCard.getByRole('button', { name: 'Sacar / Transferir' }).click();
    const transferDialog = page.getByRole('dialog');
    await expect(
      transferDialog.getByRole('heading', { name: 'Transferir entre contas' }),
    ).toBeVisible();
    await expect(transferDialog).toContainText('Livre para sacar na Caixinha');
    await expect(transferDialog).toContainText('R$ 1.500,00');

    const amountInput = transferDialog.getByLabel('Valor');
    await amountInput.click();
    await amountInput.fill('200000'); // R$ 2.000,00

    await expect(
      transferDialog.getByText(/Saldo livre insuficiente na Caixinha de Contas/i),
    ).toBeVisible();
    await expect(
      transferDialog.getByRole('button', { name: 'Reduzir / desreservar pendências' }),
    ).toBeVisible();
    await expect(transferDialog.getByRole('button', { name: 'Transferir' })).toBeDisabled();

    await assertNoHorizontalOverflow(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `TransferSheet POCKET_INSUFFICIENT_FREE_BALANCE (${testInfo.project.name})`,
    );

    // Fechamento seguro via Escape sem disparar nenhuma mutação
    await page.keyboard.press('Escape');
    await expect(transferDialog).toBeHidden();
    expect(
      controller.getMutations().filter((m) => m.pathname === '/api/v1/transfers'),
    ).toHaveLength(0);
  });

  test('executa Lançar Rendimento na Reserva de Emergência alternando Valor rendido | Saldo no banco e bloqueando YIELD_BALANCE_BELOW_CURRENT', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice1Api(page);
    await page.goto('/carteira');

    await page.getByRole('button', { name: /Reserva de Emergência/i }).click();
    const actionsDialog = page.getByRole('dialog');
    await expect(actionsDialog).toBeVisible();
    await actionsDialog.getByRole('button', { name: 'Lançar rendimento' }).click();

    const yieldDialog = page.getByRole('dialog');
    await expect(yieldDialog.getByRole('heading', { name: 'Lançar rendimento' })).toBeVisible();

    // Modo padrão: Valor rendido
    await expect(yieldDialog.getByRole('radio', { name: 'Valor rendido' })).toBeChecked();
    await expect(yieldDialog.getByLabel('Valor líquido rendido')).toBeVisible();

    // Alterna para Saldo no banco
    await yieldDialog.getByRole('radio', { name: 'Saldo no banco' }).click();
    const bankInput = yieldDialog.getByLabel('Saldo atual no banco');
    await expect(bankInput).toBeVisible();

    // Informa saldo abaixo do atual (R$ 19.000,00 < R$ 20.000,00) -> bloqueio inline YIELD_BALANCE_BELOW_CURRENT
    await bankInput.click();
    await bankInput.fill('1900000');
    await expect(
      yieldDialog.getByText(/menor que o saldo atual da caixinha/i),
    ).toBeVisible();
    await expect(yieldDialog.getByRole('button', { name: 'Registrar' })).toBeDisabled();

    await assertNoHorizontalOverflow(page);
    await assertNoCriticalOrSeriousA11yViolations(
      page,
      `YieldSheet YIELD_BALANCE_BELOW_CURRENT (${testInfo.project.name})`,
    );

    // Informa saldo válido acima do atual (R$ 20.350,00 -> rendimento calculado +R$ 350,00)
    await bankInput.click();
    await bankInput.fill('2035000');
    await expect(yieldDialog).toContainText('Rendimento calculado');
    await expect(yieldDialog).toContainText('+R$ 350,00');

    const submitBtn = yieldDialog.getByRole('button', { name: 'Registrar' });
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();
    await expect(yieldDialog).toBeHidden();

    // Saldo e rendimento acumulado atualizados
    const pocketsCard = page.getByLabel('Reserva de emergência e caixinhas de meta');
    await expect(pocketsCard).toContainText('R$ 20.350,00');
    await expect(pocketsCard).toContainText('+R$ 1.350,00');

    const yieldMutation = controller
      .getMutations()
      .find((m) => m.pathname === `/api/v1/accounts/${SLICE1_IDS.emergencyReserve}/yield`);
    expect(yieldMutation).toBeDefined();
    expect(yieldMutation?.idempotencyKey).toBeTruthy();
    expect(yieldMutation?.body).toMatchObject({
      mode: 'bank_balance',
      valueCents: 2_035_000,
    });
  });
});
