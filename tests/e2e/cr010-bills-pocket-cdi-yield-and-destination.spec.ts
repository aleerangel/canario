import { expect, type Locator, type Page, test } from '@playwright/test';
import { addDaysToIsoDate, getTodayInSaoPaulo } from '../../src/domain/date';
import type { CardsListResponse } from '../../src/web/lib/api-client';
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

const CR010_IDS = {
  cardNubank: 'a1111111-1111-4111-8111-111111111101',
  invoiceNubank: 'a2222222-2222-4222-8222-222222222201',
} as const;

function buildUncoveredInvoiceCard(): CardsListResponse['cards'][number] {
  const todayIso = getTodayInSaoPaulo();
  const billingMonth = todayIso.slice(0, 7);
  const dueDate = addDaysToIsoDate(todayIso, 6);
  return {
    id: CR010_IDS.cardNubank,
    name: 'Nubank Ultravioleta',
    limitCents: 1_500_000,
    usedLimitCents: 60_000,
    availableLimitCents: 1_440_000,
    closingDay: 5,
    dueDay: 12,
    defaultAccountId: SLICE1_IDS.operationalAccount,
    visualTheme: null,
    resolvedVisualTheme: 'purple',
    archivedAt: null,
    openInvoicesCount: 1,
    version: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    currentInvoice: {
      id: CR010_IDS.invoiceNubank,
      creditCardId: CR010_IDS.cardNubank,
      billingMonth,
      closingDate: addDaysToIsoDate(todayIso, -1),
      dueDate,
      status: 'closed',
      grossExpensesCents: 60_000,
      refundsCents: 0,
      netTotalCents: 60_000,
      paidTotalCents: 0,
      remainingCents: 60_000,
      reservedCents: 15_000,
      uncoveredCents: 45_000,
      coverageStatus: 'partially_reserved',
      version: 1,
    },
  };
}

async function assertNoCurrencyLineWrap(scope: Locator, label: string): Promise<void> {
  const wraps = await scope.evaluate((root) => {
    const violations: Array<{ text: string; rects: number }> = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const regex = /R\$\s*[\d.,]+/g;

    let current = walker.nextNode();
    while (current) {
      const parent = current.parentElement;
      if (parent) {
        const style = window.getComputedStyle(parent);
        if (style.display !== 'none' && style.visibility !== 'hidden') {
          const text = current.textContent ?? '';
          let match = regex.exec(text);
          while (match) {
            const range = document.createRange();
            range.setStart(current, match.index);
            range.setEnd(current, match.index + match[0].length);
            const rects = Array.from(range.getClientRects()).filter(
              (r) => r.width > 0 && r.height > 0,
            );
            const uniqueLines = new Set(rects.map((r) => Math.round(r.top)));
            if (uniqueLines.size > 1) {
              violations.push({ text: match[0], rects: uniqueLines.size });
            }
            match = regex.exec(text);
          }
          regex.lastIndex = 0;
        }
      }
      current = walker.nextNode();
    }
    return violations;
  });

  expect(
    wraps,
    `Quebra de linha entre R$ e dígitos detectada em ${label}: ${JSON.stringify(wraps)}`,
  ).toEqual([]);
}

async function assertMobileSheetTouchTargets(
  dialog: Locator,
  projectName: string,
  label: string,
): Promise<void> {
  if (projectName !== 'iphone-390') {
    return;
  }

  const offenders = await dialog.evaluate((root) => {
    const issues: Array<{ tag: string; text: string; width: number; height: number }> = [];
    const targets = root.querySelectorAll('input, [role="combobox"], button');
    for (const el of targets) {
      if (!(el instanceof HTMLElement)) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      // Ignora segmented controls compactos (size="sm") e botão de fechar do Sheet
      if (el.getAttribute('role') === 'radio') continue;
      // Para <input> estilizado dentro de wrapper (TextInput/MoneyInput), mede o container de toque
      const measureTarget =
        el.tagName === 'INPUT' && el.parentElement instanceof HTMLElement
          ? el.parentElement
          : el;
      const rect = measureTarget.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.height < 43.5 || rect.width < 43.5) {
        issues.push({
          tag: el.tagName.toLowerCase(),
          text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    }
    return issues;
  });

  expect(
    offenders,
    `Alvos de toque abaixo de 44×44px no mobile (${label}): ${JSON.stringify(offenders)}`,
  ).toEqual([]);
}

async function assertSheetInvariants(
  page: Page,
  dialog: Locator,
  projectName: string,
  label: string,
): Promise<void> {
  await assertNoHorizontalOverflow(page);
  await assertMinFontSize12px(page);
  await assertNoMonetaryEllipsis(page);
  await assertNoInternalSpecCodes(page);
  await assertNoCurrencyLineWrap(dialog, `${label} (${projectName})`);
  await assertMobileSheetTouchTargets(dialog, projectName, label);
  await assertNoCriticalOrSeriousA11yViolations(page, `${label} (${projectName})`);
}

async function selectRadixOption(page: Page, trigger: Locator, optionPattern: RegExp | string) {
  await trigger.click();
  const option = page.getByRole('option', { name: optionPattern });
  await expect(option).toBeVisible();
  await option.click();
}

test.describe('CR-010 — Rendimento opcional (% CDI) e destino atômico em Caixinha de Contas (bills_pocket)', () => {
  test('AccountFormSheet em bills_pocket: % do CDI opcional sem campos de meta e exibição condicional no card', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice1Api(page);
    await page.goto('/carteira');

    const billsCard = page.getByLabel('Caixinha de Contas', { exact: true });
    await expect(billsCard).toBeVisible();

    // Sem CDI configurado e sem rendimento acumulado: não exibe badge % CDI, nem métricas de rendimento, nem subtítulo redundante
    await expect(billsCard).not.toContainText('% CDI');
    await expect(billsCard).not.toContainText('Rendimento acumulado');
    await expect(billsCard).not.toContainText('Projeção líquida (12m)');
    await expect(billsCard).not.toContainText('Dinheiro separado para contas futuras');
    await expect(billsCard.getByRole('button', { name: 'Lançar rendimento' })).toBeVisible();

    await assertNoCurrencyLineWrap(billsCard, `Card bills_pocket sem CDI (${testInfo.project.name})`);

    // Abre Gerenciar -> Editar detalhes da bills_pocket
    await billsCard.getByRole('button', { name: 'Gerenciar' }).click();
    const actionsDialog = page.getByRole('dialog');
    await expect(actionsDialog).toBeVisible();
    await expect(actionsDialog.getByRole('button', { name: 'Lançar rendimento' })).toBeVisible();
    await actionsDialog.getByRole('button', { name: 'Editar detalhes' }).click();

    const editDialog = page.getByRole('dialog');
    await expect(editDialog.getByRole('heading', { name: 'Editar conta' })).toBeVisible();

    const cdiInput = editDialog.getByLabel('% do CDI (opcional)');
    await expect(cdiInput).toBeVisible();
    await expect(cdiInput).toHaveValue('');

    // Campos de meta NÃO devem aparecer para bills_pocket
    await expect(editDialog.getByLabel('Valor da meta (opcional)')).toHaveCount(0);
    await expect(editDialog.getByLabel('Data alvo (opcional)')).toHaveCount(0);
    await expect(editDialog.getByLabel('Meta de cobertura (meses)')).toHaveCount(0);

    await assertSheetInvariants(page, editDialog, testInfo.project.name, 'AccountFormSheet editar bills_pocket');

    // Configura 100% CDI e salva
    await cdiInput.fill('100');
    await editDialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(editDialog).toBeHidden();

    // Card da bills_pocket agora exibe badge 100% CDI sem Projeção líquida (12m) (CR-019)
    await expect(billsCard).toContainText('100% CDI');
    await expect(billsCard).not.toContainText('Projeção líquida (12m)');
    await expect(billsCard).not.toContainText('Rendimento acumulado');
    await assertNoCurrencyLineWrap(billsCard, `Card bills_pocket com 100% CDI (${testInfo.project.name})`);

    const patchWithCdi = controller
      .getMutations()
      .find(
        (m) => m.method === 'PATCH' && m.pathname === `/api/v1/accounts/${SLICE1_IDS.billsPocket}`,
      );
    expect(patchWithCdi?.body).toMatchObject({
      cdiPercentBps: 10000,
      targetAmountCents: null,
      targetDate: null,
      targetMonths: null,
    });

    // Limpa % CDI de volta para vazio (null)
    await billsCard.getByRole('button', { name: 'Gerenciar' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Editar detalhes' }).click();
    const clearDialog = page.getByRole('dialog');
    await clearDialog.getByLabel('% do CDI (opcional)').fill('');
    await clearDialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(clearDialog).toBeHidden();

    await expect(billsCard).not.toContainText('% CDI');
    await expect(billsCard).not.toContainText('Projeção líquida (12m)');

    const patchClear = controller
      .getMutations()
      .filter(
        (m) => m.method === 'PATCH' && m.pathname === `/api/v1/accounts/${SLICE1_IDS.billsPocket}`,
      )
      .at(-1);
    expect(patchClear?.body).toMatchObject({
      cdiPercentBps: null,
      targetAmountCents: null,
      targetDate: null,
      targetMonths: null,
    });

    // Verifica criação de nova bills_pocket: % do CDI (opcional) inicia vazio e sem metas
    await page.getByRole('button', { name: 'Nova', exact: true }).click();
    const createDialog = page.getByRole('dialog');
    await expect(createDialog.getByRole('heading', { name: 'Nova conta ou caixinha' })).toBeVisible();
    await selectRadixOption(page, createDialog.getByRole('combobox', { name: 'Tipo' }), 'Caixinha de Contas');
    await expect(createDialog.getByLabel('% do CDI (opcional)')).toHaveValue('');
    await expect(createDialog.getByLabel('Valor da meta (opcional)')).toHaveCount(0);
    await expect(createDialog.getByLabel('Meta de cobertura (meses)')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(createDialog).toBeHidden();
  });

  test('YieldSheet em bills_pocket: alternância Valor rendido / Saldo no banco, trava YIELD_BALANCE_BELOW_CURRENT e destino keep_in_pocket', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice1Api(page);
    await page.goto('/carteira');

    const billsCard = page.getByLabel('Caixinha de Contas', { exact: true });
    await billsCard.getByRole('button', { name: 'Lançar rendimento' }).click();

    const yieldDialog = page.getByRole('dialog');
    await expect(yieldDialog.getByRole('heading', { name: 'Lançar rendimento' })).toBeVisible();
    await expect(yieldDialog.getByRole('radio', { name: 'Valor rendido' })).toBeChecked();
    await expect(yieldDialog.getByRole('combobox', { name: 'Destino do rendimento' })).toContainText(
      'Manter na caixinha',
    );

    // Alterna para Saldo no banco e testa bloqueio inline YIELD_BALANCE_BELOW_CURRENT
    await yieldDialog.getByRole('radio', { name: 'Saldo no banco' }).click();
    const bankInput = yieldDialog.getByLabel('Saldo atual no banco');
    await bankInput.click();
    await bankInput.fill('450000'); // R$ 4.500,00 < R$ 5.000,00
    await expect(yieldDialog.getByText(/menor que o saldo atual da caixinha/i)).toBeVisible();
    await expect(yieldDialog.getByRole('button', { name: 'Registrar' })).toBeDisabled();

    // Informa saldo válido acima do atual: R$ 5.085,00 -> +R$ 85,00
    await bankInput.click();
    await bankInput.fill('508500');
    await expect(yieldDialog).toContainText('Rendimento calculado');
    await expect(yieldDialog).toContainText('+R$ 85,00');

    await assertSheetInvariants(
      page,
      yieldDialog,
      testInfo.project.name,
      'YieldSheet bills_pocket keep_in_pocket',
    );

    await yieldDialog.getByRole('button', { name: 'Registrar' }).click();
    await expect(yieldDialog).toBeHidden();

    // Card atualizado: saldo R$ 5.085,00, livre R$ 1.585,00, rendimento acumulado +R$ 85,00
    await expect(billsCard).toContainText('R$ 5.085,00');
    await expect(billsCard).toContainText('R$ 1.585,00');
    await expect(billsCard).toContainText('Rendimento acumulado');
    await expect(billsCard).toContainText('+R$ 85,00');
    await assertNoCurrencyLineWrap(billsCard, `Card bills_pocket pós keep_in_pocket (${testInfo.project.name})`);

    const yieldMutation = controller
      .getMutations()
      .find((m) => m.pathname === `/api/v1/accounts/${SLICE1_IDS.billsPocket}/yield`);
    expect(yieldMutation?.idempotencyKey).toBeTruthy();
    expect(yieldMutation?.body).toMatchObject({
      mode: 'bank_balance',
      valueCents: 508_500,
      destination: { type: 'keep_in_pocket' },
    });
  });

  test('YieldSheet em bills_pocket: destino Enviar para outra conta (transfer) transfere rendimento atomicamente', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice1Api(page);
    await page.goto('/carteira');

    const billsCard = page.getByLabel('Caixinha de Contas', { exact: true });
    await billsCard.getByRole('button', { name: 'Lançar rendimento' }).click();

    const yieldDialog = page.getByRole('dialog');
    const amountInput = yieldDialog.getByLabel('Valor líquido rendido');
    await amountInput.click();
    await amountInput.fill('12000'); // R$ 120,00

    await selectRadixOption(
      page,
      yieldDialog.getByRole('combobox', { name: 'Destino do rendimento' }),
      'Enviar para outra conta',
    );
    const destAccountTrigger = yieldDialog.getByRole('combobox', { name: 'Conta de destino' });
    await expect(destAccountTrigger).toBeVisible();
    await expect(destAccountTrigger).toContainText('Itaú Conta');

    // Resumo pré-confirmação claro
    await expect(yieldDialog).toContainText('+R$ 120,00');
    await expect(yieldDialog).toContainText('registrado na Caixinha e transferido para');
    await expect(yieldDialog).toContainText('Itaú Conta');

    await assertSheetInvariants(
      page,
      yieldDialog,
      testInfo.project.name,
      'YieldSheet bills_pocket transfer',
    );

    await yieldDialog.getByRole('button', { name: 'Registrar' }).click();
    await expect(yieldDialog).toBeHidden();

    // Saldo da bills_pocket permanece R$ 5.000,00, rendimento acumulado +R$ 120,00; Itaú sobe para R$ 5.620,00
    await expect(billsCard).toContainText('R$ 5.000,00');
    await expect(billsCard).toContainText('+R$ 120,00');
    await expect(page.getByLabel('Contas operacionais')).toContainText('R$ 5.620,00');

    const yieldMutation = controller
      .getMutations()
      .find((m) => m.pathname === `/api/v1/accounts/${SLICE1_IDS.billsPocket}/yield`);
    expect(yieldMutation?.idempotencyKey).toBeTruthy();
    expect(yieldMutation?.body).toMatchObject({
      mode: 'yield_amount',
      valueCents: 12_000,
      destination: {
        type: 'transfer',
        destinationAccountId: SLICE1_IDS.operationalAccount,
      },
    });
  });

  test('YieldSheet em bills_pocket: destino Aplicar em reserva (excedente em despesa pendente + fatura em aberto)', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice1Api(page, {
      cards: [buildUncoveredInvoiceCard()],
    });
    await page.goto('/carteira');

    const billsCard = page.getByLabel('Caixinha de Contas', { exact: true });
    await billsCard.getByRole('button', { name: 'Lançar rendimento' }).click();

    const yieldDialog = page.getByRole('dialog');
    const amountInput = yieldDialog.getByLabel('Valor líquido rendido');
    await amountInput.click();
    await amountInput.fill('30000'); // R$ 300,00 (> R$ 248,90 faltante em Energia Elétrica Enel)

    await selectRadixOption(
      page,
      yieldDialog.getByRole('combobox', { name: 'Destino do rendimento' }),
      'Aplicar em reserva',
    );

    const targetSelect = yieldDialog.getByRole('combobox', { name: 'Despesa ou fatura' });
    await expect(targetSelect).toBeVisible();
    await selectRadixOption(page, targetSelect, /Energia Elétrica Enel/i);

    // Preview transparente de divisão de excedente: Reservado R$ 248,90 + Excedente livre R$ 51,10
    await expect(yieldDialog).toContainText('Reservado');
    await expect(yieldDialog).toContainText('R$ 248,90');
    await expect(yieldDialog).toContainText('Excedente livre na caixinha');
    await expect(yieldDialog).toContainText('R$ 51,10');

    await assertSheetInvariants(
      page,
      yieldDialog,
      testInfo.project.name,
      'YieldSheet bills_pocket apply_reservation excedente',
    );

    await yieldDialog.getByRole('button', { name: 'Registrar' }).click();
    await expect(yieldDialog).toBeHidden();

    // Saldo R$ 5.300,00, Reservado R$ 3.748,90, Livre R$ 1.551,10
    await expect(billsCard).toContainText('R$ 5.300,00');
    await expect(billsCard).toContainText('R$ 3.748,90');
    await expect(billsCard).toContainText('R$ 1.551,10');
    await expect(billsCard).toContainText('Energia Elétrica Enel');

    const txReservationMutation = controller
      .getMutations()
      .find((m) => m.pathname === `/api/v1/accounts/${SLICE1_IDS.billsPocket}/yield`);
    expect(txReservationMutation?.idempotencyKey).toBeTruthy();
    expect(txReservationMutation?.body).toMatchObject({
      mode: 'yield_amount',
      valueCents: 30_000,
      destination: {
        type: 'apply_reservation',
        transactionId: SLICE1_IDS.txPendingEnergy,
      },
    });

    // Segundo lançamento aplicando em fatura em aberto (Fatura Nubank Ultravioleta)
    await billsCard.getByRole('button', { name: 'Lançar rendimento' }).click();
    const invoiceDialog = page.getByRole('dialog');
    const invAmountInput = invoiceDialog.getByLabel('Valor líquido rendido');
    await invAmountInput.click();
    await invAmountInput.fill('20000'); // R$ 200,00 (parcial dos R$ 450,00 faltantes)

    await selectRadixOption(
      page,
      invoiceDialog.getByRole('combobox', { name: 'Destino do rendimento' }),
      'Aplicar em reserva',
    );
    await selectRadixOption(
      page,
      invoiceDialog.getByRole('combobox', { name: 'Despesa ou fatura' }),
      /Fatura Nubank Ultravioleta/i,
    );
    await expect(invoiceDialog).toContainText('Reservado');
    await expect(invoiceDialog).toContainText('R$ 200,00');
    await expect(invoiceDialog).not.toContainText('Excedente livre na caixinha');

    await invoiceDialog.getByRole('button', { name: 'Registrar' }).click();
    await expect(invoiceDialog).toBeHidden();

    const invoiceMutation = controller
      .getMutations()
      .filter((m) => m.pathname === `/api/v1/accounts/${SLICE1_IDS.billsPocket}/yield`)
      .at(-1);
    expect(invoiceMutation?.body).toMatchObject({
      mode: 'yield_amount',
      valueCents: 20_000,
      destination: {
        type: 'apply_reservation',
        invoiceId: CR010_IDS.invoiceNubank,
      },
    });
  });

  test('YieldSheet em bills_pocket: estado vazio de apply_reservation desabilita Registrar sem bloquear outros destinos', async ({
    page,
  }, testInfo) => {
    const todayIso = getTodayInSaoPaulo();
    await mockSlice1Api(page, {
      cards: [],
      replaceTransactions: (currentMonth) => [
        {
          id: SLICE1_IDS.txReservedInternet,
          kind: 'expense',
          direction: 'out',
          scope: 'personal',
          status: 'pending',
          amountCents: 14_990,
          description: 'Internet Fibra Vivo',
          notes: null,
          dueDate: addDaysToIsoDate(todayIso, 2),
          paidDate: null,
          paidAt: null,
          effectiveDate: `${currentMonth}-28`,
          accountId: SLICE1_IDS.operationalAccount,
          categoryId: SLICE1_IDS.catHousing,
          transferGroupId: null,
          installmentGroupId: null,
          installmentNumber: null,
          installmentTotal: null,
          reservedAmountCents: 14_990,
          coverageStatus: 'reserved',
          version: 1,
          createdAt: `${currentMonth}-03T10:00:00.000Z`,
          updatedAt: `${currentMonth}-03T10:00:00.000Z`,
        },
      ],
    });
    await page.goto('/carteira');

    const billsCard = page.getByLabel('Caixinha de Contas', { exact: true });
    await billsCard.getByRole('button', { name: 'Lançar rendimento' }).click();

    const yieldDialog = page.getByRole('dialog');
    const amountInput = yieldDialog.getByLabel('Valor líquido rendido');
    await amountInput.click();
    await amountInput.fill('5000');

    await selectRadixOption(
      page,
      yieldDialog.getByRole('combobox', { name: 'Destino do rendimento' }),
      'Aplicar em reserva',
    );

    await expect(
      yieldDialog.getByText('Nenhuma despesa pendente ou fatura descoberta disponível para reservar.'),
    ).toBeVisible();
    await expect(yieldDialog.getByRole('button', { name: 'Registrar' })).toBeDisabled();

    await assertSheetInvariants(
      page,
      yieldDialog,
      testInfo.project.name,
      'YieldSheet bills_pocket apply_reservation vazio',
    );

    // Voltar para Manter na caixinha reabilita Registrar
    await selectRadixOption(
      page,
      yieldDialog.getByRole('combobox', { name: 'Destino do rendimento' }),
      'Manter na caixinha',
    );
    await expect(yieldDialog.getByRole('button', { name: 'Registrar' })).toBeEnabled();
  });

  test('Regressão: YieldSheet em goal_pocket e emergency_reserve preservado sem seletor de destino', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice1Api(page);
    await page.goto('/carteira');

    // Caixinha de Meta (Viagem Japão)
    await page.getByRole('button', { name: /Viagem Japão/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Lançar rendimento' }).click();

    const goalYieldDialog = page.getByRole('dialog');
    await expect(goalYieldDialog.getByRole('heading', { name: 'Lançar rendimento' })).toBeVisible();
    await expect(goalYieldDialog.getByRole('combobox', { name: 'Destino do rendimento' })).toHaveCount(0);
    await expect(goalYieldDialog.getByRole('combobox', { name: 'Conta de destino' })).toHaveCount(0);
    await expect(goalYieldDialog.getByRole('combobox', { name: 'Despesa ou fatura' })).toHaveCount(0);

    const amountInput = goalYieldDialog.getByLabel('Valor líquido rendido');
    await amountInput.click();
    await amountInput.fill('15000'); // R$ 150,00

    await assertSheetInvariants(
      page,
      goalYieldDialog,
      testInfo.project.name,
      'YieldSheet goal_pocket regressão',
    );

    await goalYieldDialog.getByRole('button', { name: 'Registrar' }).click();
    await expect(goalYieldDialog).toBeHidden();

    const goalMutation = controller
      .getMutations()
      .find((m) => m.pathname === `/api/v1/accounts/${SLICE1_IDS.goalPocket}/yield`);
    expect(goalMutation?.body).toMatchObject({
      mode: 'yield_amount',
      valueCents: 15_000,
    });
    expect(goalMutation?.body).not.toHaveProperty('destination');

    // Reserva de Emergência
    await page.getByRole('button', { name: /Reserva de Emergência/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Lançar rendimento' }).click();
    const emergencyYieldDialog = page.getByRole('dialog');
    await expect(emergencyYieldDialog.getByRole('combobox', { name: 'Destino do rendimento' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(emergencyYieldDialog).toBeHidden();
  });
});
