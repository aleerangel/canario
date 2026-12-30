import { expect, test } from '@playwright/test';
import {
  assertMinFontSize12px,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
} from './helpers/auth-mock';
import { holdButton } from './helpers/hold-to-delete';
import { assertNoMonetaryEllipsis } from './helpers/slice1-mock';
import {
  assertStrictSlice4A11y,
  mockSlice4PlanningApi,
  SLICE4_IDS,
} from './helpers/slice4-mock';

test.describe('Planejamento (/planejar — SLICE-4-QA, MOD-005, REQ-010/011, BR-010/011)', () => {
  test('navegação até /planejar, alternância das 3 sub-abas, fidelidade visual a 05-planning.html, WCAG 2.1 AA e alvos de toque mobile >= 44×44px', async ({
    page,
  }, testInfo) => {
    await mockSlice4PlanningApi(page);
    await page.goto('/planejar');

    await expect(page.getByRole('heading', { level: 1, name: 'Planejar' })).toBeVisible();

    const tabRec = page.getByRole('tab', { name: 'Recorrências' });
    const tabBud = page.getByRole('tab', { name: 'Orçamentos' });
    const tabCat = page.getByRole('tab', { name: 'Categorias' });
    await expect(tabRec).toHaveAttribute('aria-selected', 'true');
    await expect(tabBud).toBeVisible();
    await expect(tabCat).toBeVisible();

    // Aba 1: Recorrências — valida estrutura 2 cards (Entradas recorrentes e Despesas fixas)
    const incomesCard = page.getByLabel('Entradas recorrentes');
    const expensesCard = page.getByLabel('Despesas fixas');
    await expect(incomesCard).toBeVisible();
    await expect(expensesCard).toBeVisible();
    await expect(incomesCard).toContainText('Com distribuição');
    await expect(incomesCard).toContainText('Salário Mensal');
    await expect(incomesCard).toContainText('pessimista dia 07');
    await expect(incomesCard).toContainText('2 regras');
    await expect(expensesCard).toContainText('Próx. 60 dias');
    await expect(expensesCard).toContainText('Aluguel');
    await expect(expensesCard).toContainText('Internet Fibra');

    // Layout responsivo: 2 colunas lado a lado no Desktop, 1 coluna empilhada no Mobile
    const incomesBox = await incomesCard.boundingBox();
    const expensesBox = await expensesCard.boundingBox();
    expect(incomesBox).not.toBeNull();
    expect(expensesBox).not.toBeNull();
    if (testInfo.project.name === 'desktop-1920') {
      expect(expensesBox!.x).toBeGreaterThan(incomesBox!.x + incomesBox!.width - 10);
    } else {
      expect(expensesBox!.y).toBeGreaterThan(incomesBox!.y + incomesBox!.height - 10);
    }

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertStrictSlice4A11y(page, `/planejar aba Recorrências (${testInfo.project.name})`);

    if (testInfo.project.name === 'iphone-390') {
      const recTargets = [
        { label: '+ Recorrência', locator: page.getByRole('button', { name: 'Recorrência' }) },
        { label: 'Tab Recorrências', locator: tabRec },
        { label: 'Tab Orçamentos', locator: tabBud },
        { label: 'Tab Categorias', locator: tabCat },
        {
          label: 'Distribuir Salário Mensal',
          locator: page.getByRole('button', { name: 'Distribuir Salário Mensal' }),
        },
      ];
      for (const target of recTargets) {
        const box = await target.locator.boundingBox();
        expect(box, `Controle "${target.label}" deve estar visível`).not.toBeNull();
        expect(box!.height, `"${target.label}" altura >= 44px`).toBeGreaterThanOrEqual(44);
        expect(box!.width, `"${target.label}" largura >= 44px`).toBeGreaterThanOrEqual(44);
      }
    }

    // Aba 2: Orçamentos
    await tabBud.click();
    await expect(tabBud).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText('Receita prevista do mês')).toBeVisible();
    await expect(page.getByText('R$ 16.250,00')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Tetos de despesas' })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Metas de dinheiro guardado' }),
    ).toBeVisible();

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertStrictSlice4A11y(page, `/planejar aba Orçamentos (${testInfo.project.name})`);

    if (testInfo.project.name === 'iphone-390') {
      const budTargets = [
        { label: '+ Orçamento topo', locator: page.getByRole('button', { name: 'Orçamento' }) },
        { label: '+ Teto', locator: page.getByRole('button', { name: 'Teto' }) },
        { label: '+ Meta', locator: page.getByRole('button', { name: 'Meta' }) },
      ];
      for (const target of budTargets) {
        const box = await target.locator.boundingBox();
        expect(box, `Controle "${target.label}" deve estar visível`).not.toBeNull();
        expect(box!.height, `"${target.label}" altura >= 44px`).toBeGreaterThanOrEqual(44);
        expect(box!.width, `"${target.label}" largura >= 44px`).toBeGreaterThanOrEqual(44);
      }
    }

    // Aba 3: Categorias
    await tabCat.click();
    await expect(tabCat).toHaveAttribute('aria-selected', 'true');
    const catsList = page.getByLabel('Lista de categorias');
    await expect(catsList).toBeVisible();
    await expect(catsList).toContainText('Alimentação');
    await expect(catsList).toContainText('Reembolsos & Ajustes');
    await expect(catsList).toContainText('Entrada e saída');

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertStrictSlice4A11y(page, `/planejar aba Categorias (${testInfo.project.name})`);

    if (testInfo.project.name === 'iphone-390') {
      const catTargets = [
        { label: 'Filtro Todas', locator: page.getByRole('button', { name: 'Todas', exact: true }) },
        { label: 'Filtro Pessoal', locator: page.getByRole('button', { name: 'Pessoal', exact: true }) },
        {
          label: 'Filtro Comercial',
          locator: page.getByRole('button', { name: 'Comercial', exact: true }),
        },
      ];
      for (const target of catTargets) {
        const box = await target.locator.boundingBox();
        expect(box, `Controle "${target.label}" deve estar visível`).not.toBeNull();
        expect(box!.height, `"${target.label}" altura >= 44px`).toBeGreaterThanOrEqual(44);
        expect(box!.width, `"${target.label}" largura >= 44px`).toBeGreaterThanOrEqual(44);
      }
    }
  });

  test('Categorias com kind="both" (Entrada e Saída): criação, edição e arquivamento seguro preservando histórico (REQ-011)', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice4PlanningApi(page);
    await page.goto('/planejar');

    await page.getByRole('tab', { name: 'Categorias' }).click();

    // 1. Criação de categoria com tipo "both"
    await page.getByRole('button', { name: 'Categoria' }).click();
    const createDialog = page.getByRole('dialog');
    await expect(createDialog).toBeVisible();
    await expect(createDialog).toContainText('Nova categoria');

    await assertNoHorizontalOverflow(page);
    await assertStrictSlice4A11y(page, `CategorySheet criação (${testInfo.project.name})`);

    await createDialog.getByLabel(/Nome/i).fill('Educação & Cursos');
    await createDialog.getByRole('combobox', { name: /Aceita em/i }).click();
    await page.getByRole('option', { name: 'Entrada e Saída (Ambos)' }).click();

    await createDialog.getByRole('button', { name: 'Criar' }).click();

    await expect(
      page.getByRole('status').filter({ hasText: /Categoria "Educação & Cursos" criada/i }),
    ).toBeVisible();

    const postCall = controller
      .getMutations()
      .find((m) => m.method === 'POST' && m.pathname === '/api/v1/categories');
    expect(postCall).toBeDefined();
    expect(postCall?.idempotencyKey).toBeTruthy();
    expect(postCall?.body?.name).toBe('Educação & Cursos');
    expect(postCall?.body?.type).toBe('both');

    const catsCard = page.getByLabel('Lista de categorias');
    await expect(catsCard).toContainText('Educação & Cursos');

    // 2. Edição da categoria criada
    await catsCard.getByRole('button', { name: /Educação & Cursos/i }).click();
    const editDialog = page.getByRole('dialog');
    await expect(editDialog).toBeVisible();
    await expect(editDialog).toContainText('Editar categoria');

    await editDialog.getByLabel(/Nome/i).fill('Educação Contínua');
    await editDialog.getByRole('button', { name: 'Salvar' }).click();

    await expect(
      page.getByRole('status').filter({ hasText: /Categoria "Educação Contínua" atualizada/i }),
    ).toBeVisible();
    await expect(catsCard).toContainText('Educação Contínua');

    // 3. Exclusão/arquivamento seguro de categoria com histórico (Reembolsos & Ajustes)
    await catsCard.getByRole('button', { name: /Reembolsos & Ajustes/i }).click();
    await expect(editDialog).toBeVisible();
    await editDialog.getByRole('button', { name: 'Excluir' }).click();

    const confirmDialog = page.getByRole('dialog', { name: 'Excluir categoria?' });
    await expect(confirmDialog).toBeVisible();

    // Escape nunca exclui nada (regra segura de diálogo)
    await page.keyboard.press('Escape');
    await expect(confirmDialog).toBeHidden();
    expect(
      controller
        .getMutations()
        .filter((m) => m.method === 'DELETE' && m.pathname.includes(SLICE4_IDS.catBothPersonal)),
    ).toHaveLength(0);

    // Confirma exclusão por hold-to-delete → servidor arquiva automaticamente para preservar lançamentos
    await editDialog.getByRole('button', { name: 'Excluir' }).click();
    await expect(confirmDialog).toBeVisible();
    await holdButton(page, confirmDialog.getByRole('button', { name: 'Confirmar exclusão' }));

    await expect(
      page
        .getByRole('status')
        .filter({ hasText: /Categoria "Reembolsos & Ajustes" arquivada para preservar/i }),
    ).toBeVisible();

    const deleteCall = controller
      .getMutations()
      .find(
        (m) =>
          m.method === 'DELETE' && m.pathname === `/api/v1/categories/${SLICE4_IDS.catBothPersonal}`,
      );
    expect(deleteCall).toBeDefined();
    expect(deleteCall?.idempotencyKey).toBeTruthy();

    // Ativa switch "Mostrar arquivadas" e confirma badge "Arquivada"
    await page.getByRole('switch', { name: 'Mostrar arquivadas' }).click();
    await expect(catsCard).toContainText('Reembolsos & Ajustes');
    await expect(catsCard).toContainText('Arquivada');
  });

  test('Orçamentos (BR-010): Teto de Despesa (fixo) e Meta de Dinheiro Guardado (% da Receita Prevista) com barras de progresso e sem truncamento', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice4PlanningApi(page);
    await page.goto('/planejar');

    await page.getByRole('tab', { name: 'Orçamentos' }).click();

    // Verifica barras existentes e valores sem truncamento
    const progressBars = page.getByRole('progressbar');
    await expect(progressBars).toHaveCount(3);
    await expect(page.getByText('R$ 1.320,00 / R$ 2.000,00')).toBeVisible();
    await expect(page.getByText('Prev. R$ 1.520,00')).toBeVisible();
    await expect(page.getByText('R$ 1.480,00 / R$ 1.625,00')).toBeVisible();
    await expect(page.getByText('R$ 1.500,00 / R$ 2.437,50')).toBeVisible();

    // 1. Criar novo Teto de Despesa em valor fixo (R$ 850,00) para Transporte via botão principal + Orçamento
    await page.getByRole('button', { name: 'Orçamento' }).click();
    const capDialog = page.getByRole('dialog');
    await expect(capDialog).toBeVisible();
    await expect(capDialog).toContainText('Novo teto de despesa');

    await assertNoHorizontalOverflow(page);
    await assertStrictSlice4A11y(page, `BudgetSheet teto fixo (${testInfo.project.name})`);

    await capDialog.getByRole('combobox', { name: /Categoria/i }).click();
    await page.getByRole('option', { name: 'Transporte' }).click();

    const limitInput = capDialog.getByLabel(/Limite mensal/i);
    await limitInput.click();
    await limitInput.pressSequentially('85000'); // R$ 850,00
    await expect(limitInput).toHaveValue('850,00');

    await capDialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: /Teto de despesa criado/i }),
    ).toBeVisible();

    const createCapCall = controller
      .getMutations()
      .find(
        (m) =>
          m.method === 'POST' &&
          m.pathname === '/api/v1/budgets' &&
          m.body?.budgetKind === 'expense_cap',
      );
    expect(createCapCall).toBeDefined();
    expect(createCapCall?.idempotencyKey).toBeTruthy();
    expect(createCapCall?.body?.mode).toBe('fixed_cents');
    expect(createCapCall?.body?.targetValue).toBe(85_000);
    expect(createCapCall?.body?.categoryId).toBe(SLICE4_IDS.catTransport);

    await expect(page.getByText('Transporte')).toBeVisible();
    await expect(page.getByText('R$ 0,00 / R$ 850,00')).toBeVisible();

    // 2. Criar nova Meta de Dinheiro Guardado em % da Receita Prevista (20% = R$ 3.250,00)
    await page.getByRole('button', { name: 'Meta' }).click();
    const goalDialog = page.getByRole('dialog');
    await expect(goalDialog).toBeVisible();
    await expect(goalDialog).toContainText('Nova meta de dinheiro guardado');

    await goalDialog.getByRole('combobox', { name: /Caixinha alvo/i }).click();
    await page.getByRole('option', { name: 'Caixinha Casamento' }).click();

    await goalDialog.getByRole('radio', { name: '% da receita' }).click();
    const pctInput = goalDialog.getByLabel(/Percentual da receita prevista/i);
    await pctInput.fill('20');
    await expect(goalDialog).toContainText('Equivale a R$ 3.250,00 neste mês');

    await assertStrictSlice4A11y(page, `BudgetSheet meta % (${testInfo.project.name})`);

    await goalDialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: /Meta de dinheiro guardado criada/i }),
    ).toBeVisible();

    const createGoalCall = controller
      .getMutations()
      .find(
        (m) =>
          m.method === 'POST' &&
          m.pathname === '/api/v1/budgets' &&
          m.body?.budgetKind === 'savings_goal',
      );
    expect(createGoalCall).toBeDefined();
    expect(createGoalCall?.idempotencyKey).toBeTruthy();
    expect(createGoalCall?.body?.mode).toBe('percent_of_expected_income');
    expect(createGoalCall?.body?.targetValue).toBe(2000);
    expect(createGoalCall?.body?.targetAccountId).toBe(SLICE4_IDS.accWedding);

    await expect(page.getByRole('progressbar')).toHaveCount(5);
    await expect(page.getByText('Caixinha Casamento')).toBeVisible();
    await expect(page.getByText('R$ 0,00 / R$ 3.250,00')).toBeVisible();

    await assertNoMonetaryEllipsis(page);
    await assertNoHorizontalOverflow(page);
  });

  test('CR-020: criação de Meta de Dinheiro Guardado (savings_goal) a partir do estado vazio em /planejar e reflexo em /painel', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice4PlanningApi(page, {
      emptyBudgets: true,
      savingsContributionsByAccountId: {
        [SLICE4_IDS.accWedding]: 120_000, // R$ 1.200,00 aportados no mês
      },
    });
    await page.goto('/planejar');

    // 1. Aba Orçamentos em estado vazio (0 tetos e 0 metas)
    await page.getByRole('tab', { name: 'Orçamentos' }).click();
    await expect(page.getByText('Nenhum orçamento configurado')).toBeVisible();
    const emptyCta = page.getByRole('button', { name: 'Criar orçamento' });
    const topAddButton = page.getByRole('button', { name: 'Orçamento', exact: true });
    await expect(emptyCta).toBeVisible();
    await expect(topAddButton).toBeVisible();

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoInternalSpecCodes(page);
    await assertStrictSlice4A11y(
      page,
      `/planejar aba Orçamentos vazia (${testInfo.project.name})`,
    );

    if (testInfo.project.name === 'iphone-390') {
      for (const target of [
        { label: 'Criar orçamento (estado vazio)', locator: emptyCta },
        { label: '+ Orçamento (topo)', locator: topAddButton },
      ]) {
        const box = await target.locator.boundingBox();
        expect(box, `Controle "${target.label}" deve estar visível`).not.toBeNull();
        expect(box!.height, `"${target.label}" altura >= 44px`).toBeGreaterThanOrEqual(44);
        expect(box!.width, `"${target.label}" largura >= 44px`).toBeGreaterThanOrEqual(44);
      }
    }

    // 2. Abre BudgetSheet pelo CTA do estado vazio e alterna para Meta de aporte
    await emptyCta.click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('radiogroup', { name: 'Tipo de orçamento' })).toBeVisible();
    await expect(sheet.getByRole('combobox', { name: /Categoria/i })).toBeVisible();

    const goalOption = sheet.getByRole('radio', { name: 'Meta de aporte' });
    await goalOption.click();

    await expect(sheet).toContainText('Nova meta de dinheiro guardado');
    await expect(sheet.getByRole('combobox', { name: /Categoria/i })).toHaveCount(0);
    await expect(sheet.getByRole('combobox', { name: /Caixinha alvo/i })).toBeVisible();
    await expect(sheet.getByLabel(/Meta mensal/i)).toBeVisible();

    await assertNoHorizontalOverflow(page);
    await assertStrictSlice4A11y(
      page,
      `BudgetSheet criação Meta de aporte a partir do estado vazio (${testInfo.project.name})`,
    );

    // 3. Preenche e persiste Meta de dinheiro guardado (R$ 2.000,00 para Caixinha Casamento)
    await sheet.getByRole('combobox', { name: /Caixinha alvo/i }).click();
    await page.getByRole('option', { name: 'Caixinha Casamento' }).click();

    const targetInput = sheet.getByLabel(/Meta mensal/i);
    await targetInput.click();
    await targetInput.pressSequentially('200000'); // R$ 2.000,00
    await expect(targetInput).toHaveValue('2.000,00');

    await sheet.getByRole('button', { name: 'Salvar' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: /Meta de dinheiro guardado criada/i }),
    ).toBeVisible();

    const createGoalCall = controller
      .getMutations()
      .find(
        (m) =>
          m.method === 'POST' &&
          m.pathname === '/api/v1/budgets' &&
          m.body?.budgetKind === 'savings_goal',
      );
    expect(createGoalCall).toBeDefined();
    expect(createGoalCall?.idempotencyKey).toBeTruthy();
    expect(createGoalCall?.body?.categoryId).toBeNull();
    expect(createGoalCall?.body?.targetAccountId).toBe(SLICE4_IDS.accWedding);
    expect(createGoalCall?.body?.mode).toBe('fixed_cents');
    expect(createGoalCall?.body?.targetValue).toBe(200_000);

    // 4. Valida renderização com 0 tetos e 1 meta (divisor hairline + barra semantic.positive)
    const budgetsCard = page.getByLabel('Tetos de despesas e metas de dinheiro guardado');
    await expect(budgetsCard).toBeVisible();
    await expect(
      budgetsCard.getByRole('heading', { level: 2, name: 'Tetos de despesas' }),
    ).toBeVisible();
    await expect(
      budgetsCard.getByText('Nenhum teto de despesa configurado para este recorte.'),
    ).toBeVisible();
    const internalCapBtn = budgetsCard.getByRole('button', { name: 'Teto' });
    const internalGoalBtn = budgetsCard.getByRole('button', { name: 'Meta' });
    await expect(internalCapBtn).toBeVisible();
    await expect(internalGoalBtn).toBeVisible();

    // Divisor hairline (DS-TOK-005) entre as seções
    const hairlineDividers = budgetsCard.getByRole('separator');
    expect(await hairlineDividers.count()).toBeGreaterThanOrEqual(2);
    await expect(hairlineDividers.first()).toHaveClass(/bg-border-hairline/);

    await expect(
      budgetsCard.getByRole('heading', { level: 2, name: 'Metas de dinheiro guardado' }),
    ).toBeVisible();
    await expect(budgetsCard).toContainText('Caixinha Casamento');
    await expect(budgetsCard).toContainText('R$ 1.200,00 / R$ 2.000,00');
    await expect(budgetsCard).toContainText('60%');

    const goalBar = budgetsCard.getByRole('progressbar', {
      name: /Progresso da meta Caixinha Casamento/i,
    });
    await expect(goalBar).toBeVisible();
    await expect(goalBar).toHaveAttribute('data-variant', 'goal');
    await expect(goalBar.locator('[data-slot="progress-fill"]')).toHaveClass(
      /bg-semantic-positive/,
    );

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertStrictSlice4A11y(
      page,
      `/planejar aba Orçamentos com 0 tetos e 1 meta (${testInfo.project.name})`,
    );

    if (testInfo.project.name === 'iphone-390') {
      for (const target of [
        { label: '+ Orçamento topo', locator: topAddButton },
        { label: '+ Teto interno', locator: internalCapBtn },
        { label: '+ Meta interno', locator: internalGoalBtn },
      ]) {
        const box = await target.locator.boundingBox();
        expect(box, `Controle "${target.label}" deve estar visível`).not.toBeNull();
        expect(box!.height, `"${target.label}" altura >= 44px`).toBeGreaterThanOrEqual(44);
        expect(box!.width, `"${target.label}" largura >= 44px`).toBeGreaterThanOrEqual(44);
      }
    }

    // 5. Edição da meta preserva o tipo imutável (não exibe seletor Tipo de orçamento)
    await budgetsCard.getByRole('button', { name: /Caixinha Casamento/i }).click();
    const editSheet = page.getByRole('dialog');
    await expect(editSheet).toBeVisible();
    await expect(editSheet).toContainText('Editar meta de dinheiro guardado');
    await expect(editSheet.getByRole('radiogroup', { name: 'Tipo de orçamento' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(editSheet).toBeHidden();

    // 6. Reflexo no /painel: faixa Meta de aporte no rodapé do card Resumo Mensal
    await page.goto('/painel');
    const summaryCard = page.getByLabel('Resumo mensal');
    await expect(summaryCard).toBeVisible();
    await expect(summaryCard.getByText('Meta de aporte')).toBeVisible();
    await expect(summaryCard.getByText('R$ 1.200,00 / R$ 2.000,00')).toBeVisible();
    await expect(summaryCard.getByText('60%')).toBeVisible();

    const dashboardGoalBar = summaryCard.getByRole('progressbar', {
      name: 'Progresso da meta de aporte',
    });
    await expect(dashboardGoalBar).toBeVisible();
    await expect(dashboardGoalBar).toHaveAttribute('data-variant', 'goal');
    await expect(dashboardGoalBar.locator('[data-slot="progress-fill"]')).toHaveClass(
      /bg-semantic-positive/,
    );

    await assertNoHorizontalOverflow(page);
    await assertNoMonetaryEllipsis(page);
    await assertStrictSlice4A11y(
      page,
      `/painel com faixa Meta de aporte (${testInfo.project.name})`,
    );

    // 7. Ocultação automática no escopo Comercial
    await page.getByRole('radio', { name: 'Comercial' }).click();
    await expect(summaryCard.getByText('Meta de aporte')).toHaveCount(0);
    await expect(
      summaryCard.getByRole('progressbar', { name: 'Progresso da meta de aporte' }),
    ).toHaveCount(0);
  });

  test('Recorrências (BR-011): criação com materialização >= 60 dias, edição e pausa preservando lançamentos pagos', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice4PlanningApi(page);
    await page.goto('/planejar');

    // 1. Criar nova despesa fixa
    await page.getByRole('button', { name: 'Recorrência' }).click();
    const recDialog = page.getByRole('dialog');
    await expect(recDialog).toBeVisible();
    await expect(recDialog).toContainText('Nova recorrência');

    await assertNoHorizontalOverflow(page);
    await assertStrictSlice4A11y(page, `RecurrenceSheet criação (${testInfo.project.name})`);

    await recDialog.getByLabel(/Descrição/i).fill('Academia');
    const amountInput = recDialog.getByLabel(/Valor/i);
    await amountInput.click();
    await amountInput.pressSequentially('18000'); // R$ 180,00
    await expect(amountInput).toHaveValue('180,00');

    await recDialog.getByLabel(/Dia previsto/i).fill('12');
    await recDialog.getByRole('button', { name: 'Salvar' }).click();

    await expect(
      page
        .getByRole('status')
        .filter({ hasText: /Recorrência "Academia" criada/i }),
    ).toBeVisible();

    const postRec = controller
      .getMutations()
      .find((m) => m.method === 'POST' && m.pathname === '/api/v1/recurrences');
    expect(postRec).toBeDefined();
    expect(postRec?.idempotencyKey).toBeTruthy();
    expect(postRec?.body?.description).toBe('Academia');
    expect(postRec?.body?.amountCents).toBe(18_000);
    expect(postRec?.body?.expectedDay).toBe(12);

    const expensesCard = page.getByLabel('Despesas fixas');
    await expect(expensesCard).toContainText('Academia');
    await expect(expensesCard).toContainText('R$ 180,00');

    // 2. Editar recorrência (verifica aviso de preservação de lançamentos já pagos)
    await expensesCard.getByRole('button', { name: /Academia/i }).click();
    await expect(recDialog).toBeVisible();
    await expect(recDialog).toContainText('lançamentos já pagos são preservados');

    await recDialog.getByLabel(/Dia previsto/i).fill('14');
    await recDialog.getByRole('button', { name: 'Salvar' }).click();

    await expect(
      page
        .getByRole('status')
        .filter({ hasText: /"Academia" atualizada \(lançamentos já pagos preservados\)/i }),
    ).toBeVisible();
    await expect(expensesCard).toContainText('Dia 14');

    // 3. Pausar recorrência preservando histórico pago
    await expensesCard.getByRole('button', { name: /Academia/i }).click();
    await expect(recDialog).toBeVisible();
    await recDialog.getByRole('button', { name: 'Pausar recorrência' }).click();

    await expect(
      page
        .getByRole('status')
        .filter({ hasText: /"Academia" pausada \(lançamentos já pagos preservados\)/i }),
    ).toBeVisible();

    const pauseCall = controller
      .getMutations()
      .find((m) => m.method === 'PATCH' && m.body?.active === false);
    expect(pauseCall).toBeDefined();
    expect(pauseCall?.idempotencyKey).toBeTruthy();

    await expect(expensesCard).toContainText('Pausada');
  });

  test('Regras de distribuição (allocation_rules em UX-FLOW-001): configuração em receita recorrente, Folha de Sugestão e execução atômica', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice4PlanningApi(page);
    await page.goto('/planejar');

    const incomesCard = page.getByLabel('Entradas recorrentes');
    await expect(incomesCard).toContainText('Salário Mensal');
    await expect(incomesCard).toContainText('2 regras');

    // 1. Abre edição de Salário Mensal → Regras de distribuição
    await incomesCard.getByRole('button', { name: /^Salário Mensal/i }).click();
    const recDialog = page.getByRole('dialog');
    await expect(recDialog).toBeVisible();
    await recDialog.getByRole('button', { name: 'Regras de distribuição' }).click();

    const rulesDialog = page.getByRole('dialog', { name: 'Regras de distribuição' });
    await expect(rulesDialog).toBeVisible();
    await expect(rulesDialog).toContainText('Reserva de Emergência');
    await expect(rulesDialog).toContainText('Caixinha Casamento');

    await assertNoHorizontalOverflow(page);
    await assertStrictSlice4A11y(page, `AllocationRulesSheet (${testInfo.project.name})`);

    // Adiciona 3ª regra: Caixinha de Contas, valor fixo R$ 2.800,00, rótulo Aluguel
    await rulesDialog.getByRole('combobox', { name: /Destino/i }).click();
    await page.getByRole('option', { name: 'Caixinha de Contas' }).click();

    const ruleAmountInput = rulesDialog.getByLabel(/Valor da regra/i);
    await ruleAmountInput.click();
    await ruleAmountInput.pressSequentially('280000'); // R$ 2.800,00
    await expect(ruleAmountInput).toHaveValue('2.800,00');

    await rulesDialog.getByLabel(/Rótulo/i).fill('Aluguel');
    await rulesDialog.getByRole('button', { name: '+ Adicionar regra' }).click();

    await expect(rulesDialog).toContainText('Aluguel');
    await expect(rulesDialog).toContainText('R$ 5.500,00'); // 1.200 + 1.500 + 2.800

    await rulesDialog.getByRole('button', { name: 'Salvar regras' }).click();
    await expect(
      page
        .getByRole('status')
        .filter({ hasText: /Regras de distribuição de "Salário Mensal" salvas/i }),
    ).toBeVisible();

    const patchRules = controller
      .getMutations()
      .find(
        (m) =>
          m.method === 'PATCH' &&
          m.pathname === `/api/v1/recurrences/${SLICE4_IDS.recSalary}` &&
          Array.isArray(m.body?.allocationRules),
      );
    expect(patchRules).toBeDefined();
    expect(patchRules?.idempotencyKey).toBeTruthy();
    expect((patchRules?.body?.allocationRules as unknown[]).length).toBe(3);

    await expect(incomesCard).toContainText('3 regras');

    // 2. Abre Folha de Sugestão de Distribuição e executa atomicamente
    await page.getByRole('button', { name: 'Distribuir Salário Mensal' }).click();
    const suggestionDialog = page.getByRole('dialog', { name: 'Sugestão de distribuição' });
    await expect(suggestionDialog).toBeVisible();
    await expect(suggestionDialog).toContainText('Reserva de Emergência');
    await expect(suggestionDialog).toContainText('Caixinha Casamento');
    await expect(suggestionDialog).toContainText('Aluguel');
    await expect(suggestionDialog).toContainText('R$ 5.500,00');
    await expect(suggestionDialog).toContainText('R$ 6.500,00'); // restante na conta

    await assertNoHorizontalOverflow(page);
    await assertNoMonetaryEllipsis(page);
    await assertStrictSlice4A11y(page, `AllocationSuggestionSheet (${testInfo.project.name})`);

    await suggestionDialog.getByRole('button', { name: 'Confirmar distribuição' }).click();

    await expect(
      page.getByRole('status').filter({ hasText: /3 distribuições aplicadas · R\$ 5\.500,00/i }),
    ).toBeVisible();

    const applyCall = controller
      .getMutations()
      .find(
        (m) =>
          m.method === 'POST' &&
          m.pathname === `/api/v1/recurrences/${SLICE4_IDS.recSalary}/apply-allocations`,
      );
    expect(applyCall).toBeDefined();
    expect(applyCall?.idempotencyKey).toBeTruthy();
    expect((applyCall?.body?.items as unknown[]).length).toBe(3);
  });

  test('estados transversais UX-SCR-000 em /planejar: vazio e erro com recuperação via Tentar novamente', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice4PlanningApi(page, { scenario: 'empty' });
    await page.goto('/planejar');

    await expect(page.getByText('Nenhuma recorrência cadastrada')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nova recorrência' })).toBeVisible();
    await assertStrictSlice4A11y(page, `/planejar empty (${testInfo.project.name})`);

    // Erro com mensagem "Nenhuma regra foi alterada" + recuperação via "Tentar novamente"
    controller.setScenario('error');
    await page.reload();

    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByText('Erro ao carregar planejamento')).toBeVisible();
    await expect(page.getByText(/Nenhuma regra foi alterada/i)).toBeVisible();
    await assertStrictSlice4A11y(page, `/planejar error (${testInfo.project.name})`);

    controller.setScenario('normal');
    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(page.getByLabel('Entradas recorrentes')).toContainText('Salário Mensal');
  });
});
