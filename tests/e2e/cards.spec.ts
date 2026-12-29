import { expect, test } from '@playwright/test';
import { addMonthsToYearMonth } from '../../src/domain/date';
import { formatYearMonthShort } from '../../src/web/lib/format';
import {
  assertMinFontSize12px,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
} from './helpers/auth-mock';
import { assertNoMonetaryEllipsis } from './helpers/slice1-mock';
import {
  assertStrictSlice3A11y,
  mockSlice3CardsApi,
  SLICE3_IDS,
} from './helpers/slice3-mock';

test.describe('Cartões e Faturas (/carteira/cartoes — SLICE-3-QA, MOD-004, REQ-008, BR-008/013)', () => {
  test('Wallet empilhada sobreposta sem caixa wrapper, cartão em destaque na base, troca interativa e auditoria WCAG/mobile', async ({
    page,
  }, testInfo) => {
    await mockSlice3CardsApi(page);
    await page.goto('/carteira/cartoes');

    await expect(page.getByRole('heading', { level: 1, name: 'Cartões' })).toBeVisible();

    const wallet = page.getByRole('region', { name: 'Wallet de cartões de crédito' });
    await expect(wallet).toBeVisible();

    // Verifica que a Wallet não está envolvida por caixa wrapper (bg-surface-card)
    const walletBg = await wallet.evaluate((el) => window.getComputedStyle(el).backgroundColor);
    expect(walletBg).toBe('rgba(0, 0, 0, 0)');

    // 3 cartões renderizados: recolhidos acima e ativo (Nubank, próximo vencimento) na posição mais inferior
    const cardButtons = wallet.locator('button[data-card-id]');
    await expect(cardButtons).toHaveCount(3);

    const activeCardBtn = wallet.locator('button[data-active="true"]');
    const collapsedBtns = wallet.locator('button[data-active="false"]');
    await expect(activeCardBtn).toHaveCount(1);
    await expect(collapsedBtns).toHaveCount(2);
    await expect(activeCardBtn).toHaveAttribute('data-card-id', SLICE3_IDS.cardNubank);
    await expect(activeCardBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(activeCardBtn).toContainText('Nubank Ultravioleta');
    await expect(activeCardBtn).toContainText('Limite disponível');
    await expect(activeCardBtn).toContainText('R$ 9.500,00');

    // Valida geometria física da pilha: cartão ativo abaixo dos recolhidos e com sobreposição negativa
    const topCollapsedBox = await collapsedBtns.first().boundingBox();
    const secondCollapsedBox = await collapsedBtns.nth(1).boundingBox();
    const activeBox = await activeCardBtn.boundingBox();
    expect(topCollapsedBox).not.toBeNull();
    expect(secondCollapsedBox).not.toBeNull();
    expect(activeBox).not.toBeNull();

    expect(activeBox!.y).toBeGreaterThan(secondCollapsedBox!.y);
    expect(secondCollapsedBox!.y).toBeGreaterThan(topCollapsedBox!.y);
    // Sobreposição física: topo do cartão abaixo invade a borda inferior do cartão acima (-mt-3)
    expect(activeBox!.y).toBeLessThan(secondCollapsedBox!.y + secondCollapsedBox!.height);

    // Resumo da fatura exibe Nubank Ultravioleta com R$ 500,00
    const invoiceSummary = page.getByLabel('Resumo da fatura');
    await expect(invoiceSummary).toContainText('Nubank Ultravioleta');
    await expect(invoiceSummary).toContainText('R$ 500,00');
    await expect(page.getByLabel('Lançamentos da fatura')).toContainText('Supermercado Central');

    // Troca interativa: clicar no Itaú Black (recolhido acima) expande-o na posição mais inferior
    const itauBtn = wallet.locator(`button[data-card-id="${SLICE3_IDS.cardItauBlack}"]`);
    await itauBtn.click();

    await expect(wallet.locator('button[data-active="true"]')).toHaveAttribute(
      'data-card-id',
      SLICE3_IDS.cardItauBlack,
    );
    await expect(invoiceSummary).toContainText('Itaú Black');
    await expect(invoiceSummary).toContainText('R$ 240,00');
    await expect(page.getByLabel('Lançamentos da fatura')).toContainText('Assinatura Cloud');

    const newActiveBox = await wallet.locator('button[data-active="true"]').boundingBox();
    const nubankNowCollapsedBox = await wallet
      .locator(`button[data-card-id="${SLICE3_IDS.cardNubank}"]`)
      .boundingBox();
    expect(newActiveBox!.y).toBeGreaterThan(nubankNowCollapsedBox!.y);

    // Invariantes visuais, WCAG 2.1 AA estrita e alvos de toque mobile >= 44x44px
    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertStrictSlice3A11y(page, `/carteira/cartoes normal (${testInfo.project.name})`);

    if (testInfo.project.name === 'iphone-390') {
      const mobileTargets = [
        { label: 'Configurar', locator: page.getByRole('button', { name: 'Configurar' }) },
        { label: '+ Compra', locator: page.getByRole('button', { name: 'Compra' }) },
        { label: '+ Cartão', locator: page.getByRole('button', { name: 'Cartão' }) },
        { label: 'Pagar fatura', locator: page.getByRole('button', { name: 'Pagar fatura' }) },
        { label: 'Parcial', locator: page.getByRole('button', { name: 'Parcial' }) },
        { label: 'Reservar', locator: page.getByRole('button', { name: 'Reservar' }) },
        { label: '+ Estorno', locator: page.getByRole('button', { name: '+ Estorno' }) },
        {
          label: 'Competência anterior',
          locator: page.getByRole('button', { name: 'Competência anterior' }),
        },
        {
          label: 'Próxima competência',
          locator: page.getByRole('button', { name: 'Próxima competência' }),
        },
      ];

      const tooSmall: Array<{ label: string; width: number; height: number }> = [];
      for (const target of mobileTargets) {
        const box = await target.locator.boundingBox();
        expect(box, `Controle "${target.label}" deve estar visível`).not.toBeNull();
        if (box!.height < 44 || box!.width < 44) {
          tooSmall.push({
            label: target.label,
            width: Math.round(box!.width),
            height: Math.round(box!.height),
          });
        }
      }

      expect(
        tooSmall,
        `Alvos de toque mobile menores que 44×44px em /carteira/cartoes: ${JSON.stringify(tooSmall)}`,
      ).toEqual([]);
    }
  });

  test('criação e edição de cartão (alterar closing_day/due_day preserva 100% das compras existentes — BR-008)', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice3CardsApi(page);
    await page.goto('/carteira/cartoes');

    // 1. Criação de novo cartão via + Cartão
    await page.getByRole('button', { name: 'Cartão' }).click();
    const createDialog = page.getByRole('dialog');
    await expect(createDialog).toBeVisible();
    await expect(createDialog).toContainText('Novo cartão de crédito');

    await assertNoHorizontalOverflow(page);
    await assertStrictSlice3A11y(page, `CardFormSheet criação (${testInfo.project.name})`);

    await createDialog.getByLabel(/Nome do cartão/i).fill('C6 Carbon');
    const limitInput = createDialog.getByLabel(/Limite total/i);
    await limitInput.click();
    await limitInput.pressSequentially('800000'); // R$ 8.000,00
    await expect(limitInput).toHaveValue('8.000,00');

    // CR-006: valida faixa expandida 1..31 (closingDay = 29 e dueDay = 31)
    await createDialog.getByLabel(/Dia de fechamento/i).fill('29');
    await createDialog.getByLabel(/Dia de vencimento/i).fill('31');
    await createDialog.getByRole('button', { name: 'Salvar' }).click();

    await expect(
      page.getByRole('status').filter({ hasText: /Cartão "C6 Carbon" cadastrado/i }),
    ).toBeVisible();

    const createCall = controller
      .getMutations()
      .find((m) => m.method === 'POST' && m.pathname === '/api/v1/cards');
    expect(createCall).toBeDefined();
    expect(createCall?.idempotencyKey).toBeTruthy();
    expect(createCall?.body?.limitCents).toBe(800_000);
    expect(createCall?.body?.closingDay).toBe(29);
    expect(createCall?.body?.dueDay).toBe(31);

    // 2. Volta para Nubank Ultravioleta e edita closing_day e due_day
    const wallet = page.getByRole('region', { name: 'Wallet de cartões de crédito' });
    await wallet.locator(`button[data-card-id="${SLICE3_IDS.cardNubank}"]`).click();
    await expect(page.getByLabel('Lançamentos da fatura')).toContainText('Supermercado Central');

    await page.getByRole('button', { name: 'Configurar' }).click();
    const editDialog = page.getByRole('dialog');
    await expect(editDialog).toBeVisible();
    await expect(editDialog).toContainText('Configurar cartão');

    // Escape fecha sem efeitos colaterais
    await page.keyboard.press('Escape');
    await expect(editDialog).toBeHidden();

    // Abre novamente e altera closing_day/due_day
    await page.getByRole('button', { name: 'Configurar' }).click();
    await expect(editDialog).toBeVisible();
    await editDialog.getByLabel(/Dia de fechamento/i).fill('20');
    await editDialog.getByLabel(/Dia de vencimento/i).fill('15');
    await editDialog.getByRole('button', { name: 'Salvar' }).click();

    await expect(
      page.getByRole('status').filter({ hasText: /Cartão "Nubank Ultravioleta" atualizado/i }),
    ).toBeVisible();

    const patchCall = controller
      .getMutations()
      .find((m) => m.method === 'PATCH' && m.pathname === `/api/v1/cards/${SLICE3_IDS.cardNubank}`);
    expect(patchCall).toBeDefined();
    expect(patchCall?.idempotencyKey).toBeTruthy();
    expect(patchCall?.body?.closingDay).toBe(20);
    expect(patchCall?.body?.dueDay).toBe(15);

    // Compras existentes na fatura permanecem 100% preservadas sem perda (BR-008)
    const itemsCard = page.getByLabel('Lançamentos da fatura');
    await expect(itemsCard).toContainText('Supermercado Central');
    await expect(itemsCard).toContainText('Farmácia Vida');
    await expect(itemsCard).toContainText('Restaurante Sabor');
    await expect(page.getByLabel('Resumo da fatura')).toContainText('R$ 500,00');
  });

  test('compra parcelada com diferença de centavos na 1ª parcela (BR-008), navegação mensal YYYY-MM e estorno no cartão', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice3CardsApi(page);
    await page.goto('/carteira/cartoes');

    const currentMonth = controller.getCurrentMonth();
    const nextMonth = addMonthsToYearMonth(currentMonth, 1);

    // 1. Lançar compra parcelada R$ 100,00 em 3x (1ª parcela R$ 33,34 + 2x R$ 33,33)
    await page.getByRole('button', { name: 'Compra' }).click();
    const txDialog = page.getByRole('dialog');
    await expect(txDialog).toBeVisible();

    const amountInput = txDialog.getByLabel(/Valor/i);
    await amountInput.click();
    await amountInput.pressSequentially('10000'); // R$ 100,00
    await expect(amountInput).toHaveValue('100,00');

    await txDialog.getByLabel(/Descrição/i).fill('Fone Bluetooth');

    // Seleciona 3x no Radix Select de Parcelas (CR-013: 2 colunas com valor da parcela)
    const installmentsTrigger = txDialog.getByLabel(/Parcelas/i);
    await installmentsTrigger.click();
    await page.getByRole('option', { name: /^3x\s+R\$\s*33,33$/ }).click();
    await expect(installmentsTrigger).toContainText('3x');
    await expect(installmentsTrigger).toContainText('R$ 33,33');

    // Verifica prévia da diferença de centavos na 1ª parcela (BR-008)
    await expect(txDialog).toContainText('1ª parcela: R$ 33,34');
    await expect(txDialog).toContainText('2x de R$ 33,33');

    await assertNoHorizontalOverflow(page);
    await assertStrictSlice3A11y(page, `TransactionSheet compra parcelada (${testInfo.project.name})`);

    await txDialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(txDialog).toBeHidden();

    // Verifica item 1/3 na competência atual com R$ 33,34 e total atualizado (R$ 533,34)
    const itemsCard = page.getByLabel('Lançamentos da fatura');
    await expect(itemsCard).toContainText('Fone Bluetooth');
    await expect(itemsCard).toContainText('1/3');
    await expect(itemsCard).toContainText('R$ 33,34');
    await expect(page.getByLabel('Resumo da fatura')).toContainText('R$ 533,34');

    // 2. Navegação mensal (YYYY-MM): avança para próximo mês e valida parcela 2/3 (R$ 33,33)
    await page.getByRole('button', { name: 'Próxima competência' }).click();
    await expect(page.getByLabel('Resumo da fatura')).toContainText(
      formatYearMonthShort(nextMonth),
    );
    await expect(itemsCard).toContainText('Fone Bluetooth');
    await expect(itemsCard).toContainText('2/3');
    await expect(itemsCard).toContainText('R$ 33,33');

    // Retorna para a competência atual
    await page.getByRole('button', { name: 'Competência anterior' }).click();
    await expect(page.getByLabel('Resumo da fatura')).toContainText(
      formatYearMonthShort(currentMonth),
    );

    // 3. Lançar Estorno no cartão (+ Estorno) de R$ 50,00
    await page.getByRole('button', { name: '+ Estorno' }).click();
    await expect(txDialog).toBeVisible();

    const refundAmount = txDialog.getByLabel(/Valor/i);
    await refundAmount.click();
    await refundAmount.pressSequentially('5000'); // R$ 50,00
    await txDialog.getByLabel(/Descrição/i).fill('Estorno Supermercado');
    await txDialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(txDialog).toBeHidden();

    // Estorno abate imediatamente total da fatura (R$ 533,34 - R$ 50,00 = R$ 483,34)
    const summaryCard = page.getByLabel('Resumo da fatura');
    await expect(summaryCard).toContainText('Estornos -R$ 50,00');
    await expect(summaryCard).toContainText('R$ 483,34');
    await expect(itemsCard).toContainText('Estorno Supermercado');
    await expect(itemsCard).toContainText('- R$ 50,00');
  });

  test('CR-013: seletor de Parcelas em 2 colunas (zerado, R$ 100,00, R$ 0,05, R$ 12.345,67, alinhamento, largura Desktop e axe-core aberto/fechado)', async ({
    page,
  }, testInfo) => {
    await mockSlice3CardsApi(page);
    await page.goto('/carteira/cartoes');

    await page.getByRole('button', { name: 'Compra' }).click();
    const txDialog = page.getByRole('dialog');
    await expect(txDialog).toBeVisible();

    const amountInput = txDialog.getByLabel(/Valor/i);
    const installmentsTrigger = txDialog.getByLabel(/Parcelas/i);
    await expect(installmentsTrigger).toBeVisible();

    // 1. Estado zerado (R$ 0,00): rótulos neutros sem "R$ 0,00"
    await expect(amountInput).toHaveValue('0,00');
    await expect(installmentsTrigger).toContainText('À vista (1x)');
    await expect(installmentsTrigger).not.toContainText('R$');

    await installmentsTrigger.click();
    const listbox = page.getByRole('listbox');
    await expect(listbox).toBeVisible();

    const zeroOptionTexts = await page.getByRole('option').allInnerTexts();
    expect(zeroOptionTexts.length).toBe(11);
    expect(zeroOptionTexts[0]).toContain('À vista (1x)');
    expect(zeroOptionTexts.some((text) => text.includes('R$'))).toBe(false);

    await page.keyboard.press('Escape');
    await expect(listbox).toBeHidden();

    // 2. Valor preenchido (R$ 100,00): opções em 2 colunas, alinhamento vertical e axe-core com dropdown aberto
    await amountInput.click();
    await amountInput.pressSequentially('10000'); // R$ 100,00
    await expect(amountInput).toHaveValue('100,00');

    // Trigger fechado já reflete 1x + R$ 100,00 com tabular-nums e alvo de toque >= 44px
    await expect(installmentsTrigger).toContainText('À vista (1x)');
    await expect(installmentsTrigger).toContainText('R$ 100,00');
    const triggerFontVariant = await installmentsTrigger.evaluate(
      (el) => window.getComputedStyle(el).fontVariantNumeric,
    );
    expect(triggerFontVariant).toContain('tabular-nums');
    const triggerBox = await installmentsTrigger.boundingBox();
    expect(triggerBox).not.toBeNull();
    expect(triggerBox!.height).toBeGreaterThanOrEqual(44);

    await installmentsTrigger.click();
    await expect(listbox).toBeVisible();

    await expect(page.getByRole('option', { name: /^À vista \(1x\)\s+R\$\s*100,00$/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /^2x\s+R\$\s*50,00$/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /^3x\s+R\$\s*33,33$/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /^4x\s+R\$\s*25,00$/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /^5x\s+R\$\s*20,00$/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /^10x\s+R\$\s*10,00$/ })).toBeVisible();

    // Nenhuma linha poluída com "(1ª R$"
    const filledOptionTexts = await page.getByRole('option').allInnerTexts();
    expect(filledOptionTexts.some((text) => text.includes('(1ª'))).toBe(false);

    // Alvos de toque >= 44px nas opções visíveis
    const visibleOptions = page.getByRole('option');
    const optionCount = await visibleOptions.count();
    for (let idx = 0; idx < Math.min(optionCount, 5); idx += 1) {
      const optBox = await visibleOptions.nth(idx).boundingBox();
      expect(optBox, `Opção índice ${idx} deve ter boundingBox`).not.toBeNull();
      expect(optBox!.height).toBeGreaterThanOrEqual(44);
    }

    // Alinhamento vertical consistente da coluna direita de valores (slot fixo do CheckIcon)
    const rightEdges = await listbox.locator('[role="option"] .money-value').evaluateAll((els) =>
      els.slice(0, 5).map((el) => {
        const rect = el.getBoundingClientRect();
        return rect.x + rect.width;
      }),
    );
    expect(rightEdges.length).toBeGreaterThanOrEqual(4);
    const maxRightDiff = Math.max(...rightEdges) - Math.min(...rightEdges);
    expect(
      maxRightDiff,
      `Coluna de valores desalinhada entre item selecionado e demais itens: ${JSON.stringify(rightEdges)}`,
    ).toBeLessThanOrEqual(1);

    // Auditoria visual e WCAG 2.1 AA com o seletor Parcelas ABERTO
    await assertNoHorizontalOverflow(page);
    await assertNoMonetaryEllipsis(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    await assertStrictSlice3A11y(page, `CR-013 Parcelas aberto (${testInfo.project.name})`);

    // Seleciona 3x e valida Trigger fechado + banner role="status" (BR-008) + axe-core FECHADO
    await page.getByRole('option', { name: /^3x\s+R\$\s*33,33$/ }).click();
    await expect(listbox).toBeHidden();

    await expect(installmentsTrigger).toContainText('3x');
    await expect(installmentsTrigger).toContainText('R$ 33,33');

    const statusBanner = txDialog.getByRole('status');
    await expect(statusBanner).toBeVisible();
    await expect(statusBanner).toContainText('1ª parcela: R$ 33,34 · demais 2x de R$ 33,33');

    await assertNoHorizontalOverflow(page);
    await assertNoMonetaryEllipsis(page);
    await assertStrictSlice3A11y(page, `CR-013 Parcelas fechado (${testInfo.project.name})`);

    // 3. Caso de borda R$ 0,05 (0 < amountCents < N): 1x–5x com valor, 6x–24x sem valor
    await amountInput.click();
    for (let i = 0; i < 6; i += 1) {
      await amountInput.press('Backspace');
    }
    await amountInput.pressSequentially('5'); // R$ 0,05
    await expect(amountInput).toHaveValue('0,05');

    await installmentsTrigger.click();
    await expect(listbox).toBeVisible();

    await expect(page.getByRole('option', { name: /^À vista \(1x\)\s+R\$\s*0,05$/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /^2x\s+R\$\s*0,02$/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /^3x\s+R\$\s*0,01$/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /^4x\s+R\$\s*0,01$/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /^5x\s+R\$\s*0,01$/ })).toBeVisible();

    for (const label of ['6x', '8x', '10x', '12x', '18x', '24x']) {
      const opt = page.getByRole('option', { name: label, exact: true });
      await expect(opt).toBeVisible();
      await expect(opt).not.toContainText('R$');
    }

    await page.keyboard.press('Escape');
    await expect(listbox).toBeHidden();

    // 4. Valor alto (R$ 12.345,67) em 390×844 e 1920×1080: 0px overflow, zero ellipsis, alinhamento e largura total no Desktop
    await amountInput.click();
    await amountInput.press('Backspace');
    await amountInput.pressSequentially('1234567'); // R$ 12.345,67
    await expect(amountInput).toHaveValue('12.345,67');

    // Largura total no fluxo de cartão no Desktop (ocupa 100% da largura útil do formulário, ~420px)
    if (testInfo.project.name === 'desktop-1920') {
      const formBox = await txDialog.locator('form').boundingBox();
      const fullTriggerBox = await installmentsTrigger.boundingBox();
      expect(formBox).not.toBeNull();
      expect(fullTriggerBox).not.toBeNull();
      expect(Math.abs(fullTriggerBox!.width - formBox!.width)).toBeLessThanOrEqual(2);
      expect(fullTriggerBox!.width).toBeGreaterThanOrEqual(380);
    }

    await installmentsTrigger.click();
    await expect(listbox).toBeVisible();

    await expect(
      page.getByRole('option', { name: /^À vista \(1x\)\s+R\$\s*12\.345,67$/ }),
    ).toBeVisible();
    await expect(page.getByRole('option', { name: /^12x\s+R\$\s*1\.028,80$/ })).toBeVisible();

    // Listbox contido dentro do viewport sem transbordo lateral
    const viewport = page.viewportSize();
    const listboxBox = await listbox.boundingBox();
    expect(viewport).not.toBeNull();
    expect(listboxBox).not.toBeNull();
    expect(listboxBox!.x).toBeGreaterThanOrEqual(0);
    expect(listboxBox!.x + listboxBox!.width).toBeLessThanOrEqual(viewport!.width);

    // Alinhamento vertical preservado com valores altos
    const highValueRightEdges = await listbox
      .locator('[role="option"] .money-value')
      .evaluateAll((els) =>
        els.slice(0, 5).map((el) => {
          const rect = el.getBoundingClientRect();
          return rect.x + rect.width;
        }),
      );
    expect(Math.max(...highValueRightEdges) - Math.min(...highValueRightEdges)).toBeLessThanOrEqual(
      1,
    );

    await assertNoHorizontalOverflow(page);
    await assertNoMonetaryEllipsis(page);

    await page.keyboard.press('Escape');
    await expect(listbox).toBeHidden();
  });

  test('reserva de fatura em Caixinha de Contas (BR-004) e quitação por itens, parcial genérico e integral sem duplicidade', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice3CardsApi(page, { paymentDelayMs: 120 });
    await page.goto('/carteira/cartoes');

    const summaryCard = page.getByLabel('Resumo da fatura');
    await expect(summaryCard).toContainText('R$ 500,00');

    // 1. Reservar R$ 200,00 da fatura na Caixinha de Contas (BR-004)
    await page.getByRole('button', { name: 'Reservar' }).click();
    const reserveDialog = page.getByRole('dialog');
    await expect(reserveDialog).toBeVisible();

    const reserveInput = reserveDialog.getByLabel(/Valor reservado para esta fatura/i);
    await reserveInput.click();
    // MoneyInput inicia preenchido com 500,00 (5 dígitos); Backspace remove 1 dígito por vez (DS-COMP-002)
    for (let i = 0; i < 6; i += 1) {
      await reserveInput.press('Backspace');
    }
    await reserveInput.pressSequentially('20000'); // R$ 200,00
    await expect(reserveInput).toHaveValue('200,00');

    await assertNoHorizontalOverflow(page);
    await assertStrictSlice3A11y(page, `ReservationSheet fatura (${testInfo.project.name})`);

    await reserveDialog.getByRole('button', { name: 'Confirmar reserva' }).click();
    await expect(reserveDialog).toBeHidden();

    await expect(summaryCard).toContainText('40% reservada');
    await expect(summaryCard).toContainText('Reservado na caixinha');
    await expect(summaryCard).toContainText('R$ 200,00');
    await expect(summaryCard).toContainText('Falta reservar');
    await expect(summaryCard).toContainText('R$ 300,00');
    await expect(page.getByRole('button', { name: 'Ajustar reserva' })).toBeVisible();

    const reserveMutation = controller
      .getMutations()
      .find((m) => m.method === 'POST' && m.pathname === '/api/v1/reservations');
    expect(reserveMutation).toBeDefined();
    expect(reserveMutation?.body?.invoiceId).toBe(SLICE3_IDS.invNubankCurrent);
    expect(reserveMutation?.body?.reservedAmountCents).toBe(20_000);

    // 2. Pagamento de item específico (Farmácia Vida — R$ 120,00)
    await page.getByRole('button', { name: 'Parcial', exact: true }).click();
    const payDialog = page.getByRole('dialog');
    await expect(payDialog).toBeVisible();
    await payDialog.getByRole('radio', { name: 'Por item' }).click();
    await payDialog.getByRole('checkbox', { name: /Farmácia Vida/i }).click();
    await expect(payDialog).toContainText('R$ 120,00');

    await assertNoHorizontalOverflow(page);
    await assertStrictSlice3A11y(page, `InvoicePaymentSheet por item (${testInfo.project.name})`);

    await payDialog.getByRole('button', { name: 'Pagar R$ 120,00' }).click();
    await expect(payDialog).toBeHidden();

    await expect(summaryCard).toContainText('Parcialmente paga');
    await expect(summaryCard).toContainText('R$ 380,00'); // Restante
    await expect(summaryCard).toContainText('R$ 120,00'); // Já pago
    await expect(page.getByLabel('Lançamentos da fatura')).toContainText('Quitado');

    // 3. Pagamento parcial genérico (Valor livre — R$ 100,00)
    await page.getByRole('button', { name: 'Parcial', exact: true }).click();
    await expect(payDialog).toBeVisible();
    const genericInput = payDialog.getByLabel(/Valor a pagar agora/i);
    await genericInput.click();
    await genericInput.pressSequentially('10000'); // R$ 100,00
    await payDialog.getByRole('button', { name: 'Pagar R$ 100,00' }).click();
    await expect(payDialog).toBeHidden();

    await expect(summaryCard).toContainText('R$ 280,00'); // Restante (500 - 120 - 100)
    await expect(summaryCard).toContainText('R$ 220,00'); // Já pago

    // 4. Quitação integral do saldo restante (R$ 280,00 — sem duplicar R$ 220,00 já pagos!)
    // Inclui teste de trava de duplo clique + Idempotency-Key
    await page.getByRole('button', { name: 'Pagar fatura' }).click();
    await expect(payDialog).toBeVisible();
    await expect(payDialog).toContainText('R$ 280,00');

    const fullPayBtn = payDialog.getByRole('button', { name: 'Pagar R$ 280,00' });
    await fullPayBtn.evaluate((el) => {
      (el as HTMLButtonElement).click();
      (el as HTMLButtonElement).click();
    });
    await expect(payDialog).toBeHidden();

    // Fatura 100% quitada sem duplicidade: Restante R$ 0,00, Total R$ 500,00, Já pago R$ 500,00
    await expect(summaryCard).toContainText('Paga');
    await expect(summaryCard).toContainText('R$ 0,00');
    await expect(summaryCard).toContainText('R$ 500,00');

    const paymentsCard = page.getByLabel('Pagamentos registrados na fatura');
    await expect(paymentsCard).toBeVisible();
    await expect(paymentsCard).toContainText('Pagamento por itens');
    await expect(paymentsCard).toContainText('Pagamento parcial');
    await expect(paymentsCard).toContainText('Pagamento integral');

    const paymentMutations = controller
      .getMutations()
      .filter((m) => m.pathname.endsWith('/payments'));
    expect(paymentMutations).toHaveLength(3);
    expect(paymentMutations.every((m) => Boolean(m.idempotencyKey))).toBe(true);

    await assertNoMonetaryEllipsis(page);
    await assertStrictSlice3A11y(page, `/carteira/cartoes quitada (${testInfo.project.name})`);
  });

  test('estados transversais (erro com Tentar novamente e vazio com CTA Adicionar cartão)', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice3CardsApi(page, { scenario: 'error' });
    await page.goto('/carteira/cartoes');

    await expect(page.getByText('Erro ao carregar cartões')).toBeVisible();
    await expect(page.getByText(/Nenhum saldo foi alterado/i)).toBeVisible();

    controller.setScenario('empty');
    await page.getByRole('button', { name: 'Tentar novamente' }).click();

    await expect(page.getByText('Nenhum cartão cadastrado')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Adicionar cartão' })).toBeVisible();

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    await assertStrictSlice3A11y(page, `/carteira/cartoes vazio (${testInfo.project.name})`);
  });
});

test.describe('Integração da Wallet Empilhada em /painel (SLICE-3-QA, 01-dashboard.html, UX-SCR-001)', () => {
  test('Wallet empilhada visível e interativa em /painel, navegação para /carteira/cartoes e auditoria WCAG sem regressões', async ({
    page,
  }, testInfo) => {
    await mockSlice3CardsApi(page);
    await page.goto('/painel');

    await expect(page.getByRole('heading', { level: 1, name: 'Painel' })).toBeVisible();

    const walletSection = page.getByLabel('Wallet de cartões de crédito');
    await expect(walletSection).toBeVisible();
    await expect(walletSection).toContainText('Cartões · Próx. vencimento');

    const walletStack = page.getByRole('region', {
      name: 'Cartões ordenados por próximo vencimento',
    });
    await expect(walletStack).toBeVisible();

    // Sem caixa wrapper
    const stackBg = await walletStack.evaluate((el) => window.getComputedStyle(el).backgroundColor);
    expect(stackBg).toBe('rgba(0, 0, 0, 0)');

    // 3 cartões empilhados com Nubank Ultravioleta (próximo vencimento) expandido na posição mais inferior
    const activeBtn = walletStack.locator('button[data-active="true"]');
    const collapsedBtns = walletStack.locator('button[data-active="false"]');
    await expect(activeBtn).toHaveAttribute('data-card-id', SLICE3_IDS.cardNubank);
    await expect(activeBtn).toContainText('Nubank Ultravioleta');
    await expect(activeBtn).toContainText('R$ 500,00');
    await expect(activeBtn).toContainText('Limite disponível');
    await expect(collapsedBtns).toHaveCount(2);

    const activeBox = await activeBtn.boundingBox();
    const collapsedBox = await collapsedBtns.last().boundingBox();
    expect(activeBox).not.toBeNull();
    expect(collapsedBox).not.toBeNull();
    expect(activeBox!.y).toBeGreaterThan(collapsedBox!.y);
    expect(activeBox!.y).toBeLessThan(collapsedBox!.y + collapsedBox!.height);

    // Ordem responsiva fiel a 01-dashboard.html
    const summaryBox = await page.getByLabel('Resumo mensal').boundingBox();
    const walletBox = await walletSection.boundingBox();
    const categoryBox = await page.getByLabel('Por categoria').boundingBox();
    if (testInfo.project.name === 'iphone-390') {
      expect(walletBox!.y).toBeGreaterThan(summaryBox!.y);
      expect(categoryBox!.y).toBeGreaterThan(walletBox!.y);
    } else {
      expect(walletBox!.x).toBeGreaterThan(summaryBox!.x);
    }

    // Troca interativa de cartão na Wallet de /painel
    await walletStack.locator(`button[data-card-id="${SLICE3_IDS.cardItauBlack}"]`).click();
    await expect(walletStack.locator('button[data-active="true"]')).toHaveAttribute(
      'data-card-id',
      SLICE3_IDS.cardItauBlack,
    );
    await expect(walletStack.locator('button[data-active="true"]')).toContainText('R$ 240,00');

    // Auditoria WCAG 2.1 AA estrita + invariantes visuais em /painel com Wallet ativa
    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertStrictSlice3A11y(page, `/painel com Wallet ativa (${testInfo.project.name})`);

    // Navegação direta para /carteira/cartoes via "Ver faturas"
    await walletSection.getByRole('button', { name: 'Ver faturas' }).click();
    await expect(page).toHaveURL(/\/carteira\/cartoes$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Cartões' })).toBeVisible();
  });
});
