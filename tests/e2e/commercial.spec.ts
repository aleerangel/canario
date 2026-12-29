import { expect, test } from '@playwright/test';
import {
  assertMinFontSize12px,
  assertNoHorizontalOverflow,
  assertNoInternalSpecCodes,
} from './helpers/auth-mock';
import { holdButton } from './helpers/hold-to-delete';
import { assertNoMonetaryEllipsis } from './helpers/slice1-mock';
import {
  assertStrictSlice5A11y,
  mockSlice5CommercialApi,
  SLICE5_IDS,
} from './helpers/slice5-mock';

test.describe('Comercial Enxuto (/comercial* — SLICE-5-QA, MOD-007, REQ-012/013, BR-006/007)', () => {
  test('navegação nas 4 rotas reais (/comercial, /comercial/vendas, /comercial/clientes, /comercial/catalogo), evolução 6m|12m, fidelidade visual a 06-commercial.html, WCAG 2.1 AA e alvos de toque mobile >= 44×44px', async ({
    page,
  }, testInfo) => {
    await mockSlice5CommercialApi(page);
    await page.goto('/comercial');

    // 1. Raio-X Comercial (/comercial)
    await expect(
      page.getByRole('heading', { level: 1, name: 'Comercial' }),
    ).toBeVisible();

    const subNav = page.getByRole('navigation', {
      name: 'Sub-navegação do Comercial',
    });
    const tabXray = subNav.getByRole('button', { name: 'Raio-X' });
    const tabSales = subNav.getByRole('button', { name: 'Vendas' });
    const tabClients = subNav.getByRole('button', { name: 'Clientes' });
    const tabCatalog = subNav.getByRole('button', { name: 'Catálogo' });

    await expect(tabXray).toHaveAttribute('aria-current', 'page');
    await expect(tabSales).toBeVisible();
    await expect(tabClients).toBeVisible();
    await expect(tabCatalog).toBeVisible();

    // Grade 2x2 de indicadores em regime de caixa:
    // Faturamento = R$ 900,00 (à vista Marina) + R$ 200,00 (amortização Carlos) = R$ 1.100,00
    // (Fiado vencido de R$ 360,00 do Lucas NÃO entra no faturamento consolidado!)
    // Mês anterior = R$ 800,00 -> +37,5% vs. mês ant.
    // Despesas = R$ 300,00 -> Lucro líquido = R$ 800,00
    // Ticket médio = R$ 1.100,00 / 2 vendas = R$ 550,00
    const kpiCard = page.getByLabel('Indicadores comerciais');
    await expect(kpiCard).toBeVisible();
    await expect(kpiCard).toContainText('Faturamento');
    await expect(kpiCard).toContainText('R$ 1.100,00');
    await expect(kpiCard).toContainText('+37,5% vs. mês ant.');
    await expect(kpiCard).toContainText('Despesas');
    await expect(kpiCard).toContainText('R$ 300,00');
    await expect(kpiCard).toContainText('Lucro líquido');
    await expect(kpiCard).toContainText('R$ 800,00');
    await expect(kpiCard).toContainText('Regime de caixa');
    await expect(kpiCard).toContainText('Ticket médio');
    await expect(kpiCard).toContainText('R$ 550,00');
    await expect(kpiCard).toContainText('2 vendas');

    // Card Fiados em aberto (A receber: R$ 300,00 + R$ 360,00 = R$ 660,00 | Vencido: R$ 360,00)
    const fiadoBtn = page.getByRole('button', { name: /Fiados em aberto/i });
    await expect(fiadoBtn).toBeVisible();
    await expect(fiadoBtn).toContainText('A receber (2)');
    await expect(fiadoBtn).toContainText('R$ 660,00');
    await expect(fiadoBtn).toContainText('Vencido (1)');
    await expect(fiadoBtn).toContainText('R$ 360,00');

    // Top clientes (recebido) e Mais vendidos
    const topClientsCard = page.getByLabel('Top clientes');
    await expect(topClientsCard).toContainText('Marina Costa');
    await expect(topClientsCard).toContainText('R$ 900,00');
    await expect(topClientsCard).toContainText('Carlos Mendes');
    await expect(topClientsCard).toContainText('R$ 200,00');
    // Lucas não pagou nada -> não aparece em Top clientes recebidos
    await expect(topClientsCard).not.toContainText('Lucas Ferreira');

    const topItemsCard = page.getByLabel('Mais vendidos');
    await expect(topItemsCard).toContainText('Consultoria Estratégica');
    await expect(topItemsCard).toContainText('Mentoria Individual');

    // Layout responsivo: 2 colunas lado a lado no Desktop, 1 coluna empilhada no Mobile
    const kpiBox = await kpiCard.boundingBox();
    const topClientsBox = await topClientsCard.boundingBox();
    expect(kpiBox).not.toBeNull();
    expect(topClientsBox).not.toBeNull();
    if (testInfo.project.name === 'desktop-1920') {
      expect(topClientsBox!.x).toBeGreaterThan(kpiBox!.x + kpiBox!.width - 10);
    } else {
      expect(topClientsBox!.y).toBeGreaterThan(kpiBox!.y + kpiBox!.height - 10);
    }

    // Alternância de evolução 6m | 12m sem overflow horizontal
    await expect(
      page.getByRole('heading', { level: 2, name: 'Evolução comercial' }),
    ).toBeVisible();
    await page.getByRole('radio', { name: '12m' }).click();
    await expect(page.getByRole('radio', { name: '12m' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertStrictSlice5A11y(
      page,
      `/comercial Raio-X 12m (${testInfo.project.name})`,
    );

    // Volta para 6m e valida alvos de toque >= 44×44px no iPhone 390px
    await page.getByRole('radio', { name: '6m' }).click();
    if (testInfo.project.name === 'iphone-390') {
      const mobileTargets = [
        {
          label: '+ Venda',
          locator: page.getByRole('button', { name: 'Venda', exact: true }),
        },
        { label: 'Aba Raio-X', locator: tabXray },
        { label: 'Aba Vendas', locator: tabSales },
        { label: 'Aba Clientes', locator: tabClients },
        { label: 'Aba Catálogo', locator: tabCatalog },
      ];
      for (const target of mobileTargets) {
        const box = await target.locator.boundingBox();
        expect(box, `Controle "${target.label}" deve estar visível`).not.toBeNull();
        expect(box!.height, `"${target.label}" altura >= 44px`).toBeGreaterThanOrEqual(44);
        expect(box!.width, `"${target.label}" largura >= 44px`).toBeGreaterThanOrEqual(44);
      }
    }

    // 2. Navegação para /comercial/vendas
    await tabSales.click();
    await page.waitForURL((url) => url.pathname === '/comercial/vendas');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Vendas & Fiados' }),
    ).toBeVisible();
    await expect(tabSales).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('Marina Costa')).toBeVisible();
    await expect(page.getByText('Carlos Mendes')).toBeVisible();
    await expect(page.getByText('Lucas Ferreira')).toBeVisible();
    await expect(page.getByText('Vencido · R$ 360,00')).toBeVisible();
    await expect(page.getByText('Falta R$ 300,00')).toBeVisible();

    // Ausência de campos descartados
    await expect(
      page.getByText(/estoque|whatsapp|chave pix|selo vip|radar de retorno/i),
    ).toHaveCount(0);

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertStrictSlice5A11y(
      page,
      `/comercial/vendas (${testInfo.project.name})`,
    );

    // 3. Navegação para /comercial/clientes
    await tabClients.click();
    await page.waitForURL((url) => url.pathname === '/comercial/clientes');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Clientes' }),
    ).toBeVisible();
    await expect(tabClients).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('Marina Costa')).toBeVisible();
    await expect(page.getByText('Fiado R$ 300,00')).toBeVisible();
    await expect(page.getByText('Vencido R$ 360,00')).toBeVisible();
    await expect(
      page.getByText(/whatsapp|chave pix|selo vip|clube de assinaturas/i),
    ).toHaveCount(0);

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertStrictSlice5A11y(
      page,
      `/comercial/clientes (${testInfo.project.name})`,
    );

    // 4. Navegação para /comercial/catalogo
    await tabCatalog.click();
    await page.waitForURL((url) => url.pathname === '/comercial/catalogo');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Catálogo' }),
    ).toBeVisible();
    await expect(tabCatalog).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('Consultoria Estratégica')).toBeVisible();
    await expect(page.getByText('Kit Premium')).toBeVisible();
    await expect(page.getByText(/estoque|peças por serviço/i)).toHaveCount(0);

    await assertNoHorizontalOverflow(page);
    await assertMinFontSize12px(page);
    await assertNoMonetaryEllipsis(page);
    await assertNoInternalSpecCodes(page);
    await assertStrictSlice5A11y(
      page,
      `/comercial/catalogo (${testInfo.project.name})`,
    );
  });

  test('Catálogo (/comercial/catalogo): criar, editar, inativar com confirmação segura e reativar sem campos descartados', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice5CommercialApi(page);
    await page.goto('/comercial/catalogo');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Catálogo' }),
    ).toBeVisible();

    // Criar novo item
    await page.getByRole('button', { name: 'Item' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole('heading', { name: 'Novo item do catálogo' }),
    ).toBeVisible();

    // Zero campos de estoque ou peças
    await expect(dialog.getByText(/estoque|peças|sku|custo unitário/i)).toHaveCount(
      0,
    );

    await assertStrictSlice5A11y(
      page,
      `Sheet Novo item do catálogo (${testInfo.project.name})`,
    );

    await dialog.getByLabel('Nome').fill('Revisão Completa');
    await dialog.getByRole('radio', { name: 'Serviço' }).click();
    const priceInput = dialog.getByLabel('Preço padrão');
    await priceInput.click();
    await priceInput.pressSequentially('19500');

    await dialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByText('Revisão Completa', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText('R$ 195,00', { exact: true })).toBeVisible();

    const postMutation = controller
      .getMutations()
      .find(
        (m) =>
          m.method === 'POST' && m.pathname === '/api/v1/commercial/catalog',
      );
    expect(postMutation?.idempotencyKey).toBeTruthy();
    expect(postMutation?.body?.defaultPriceCents).toBe(19_500);

    // Editar item e inativar com confirmação segura (Escape cancela sem inativar)
    await page.getByRole('button', { name: /Revisão Completa/i }).click();
    const editDialog = page.getByRole('dialog');
    await expect(editDialog).toBeVisible();
    await editDialog.getByLabel('Nome').fill('Revisão Completa Plus');
    await editDialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(editDialog).toBeHidden();
    await expect(
      page.getByText('Revisão Completa Plus', { exact: true }),
    ).toBeVisible();

    // Inativar
    await page.getByRole('button', { name: /Revisão Completa Plus/i }).click();
    const archiveDialog = page.getByRole('dialog');
    await archiveDialog
      .getByRole('button', { name: 'Inativar / excluir item' })
      .click();
    await expect(
      archiveDialog.getByRole('button', { name: 'Confirmar inativação' }),
    ).toBeVisible();

    // Escape fecha sem executar inativação
    await page.keyboard.press('Escape');
    await expect(archiveDialog).toBeHidden();
    await expect(
      page.getByText('Revisão Completa Plus', { exact: true }),
    ).toBeVisible();

    // Reabre e confirma inativação por hold-to-delete
    await page.getByRole('button', { name: /Revisão Completa Plus/i }).click();
    const confirmDialog = page.getByRole('dialog');
    await confirmDialog
      .getByRole('button', { name: 'Inativar / excluir item' })
      .click();
    await holdButton(
      page,
      confirmDialog.getByRole('button', { name: 'Confirmar inativação' }),
    );
    await expect(confirmDialog).toBeHidden();

    // Item some da lista de ativos e reaparece com "Mostrar inativos"
    await expect(
      page.getByText('Revisão Completa Plus', { exact: true }),
    ).toHaveCount(0);
    await page.getByRole('switch', { name: /Mostrar inativos/i }).click();
    await expect(
      page.getByText('Revisão Completa Plus', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Inativo', { exact: true })).toBeVisible();
  });

  test('Clientes (/comercial/clientes): criar, abrir ficha com saldo fiado e histórico, editar e validar WCAG 2.1 AA', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice5CommercialApi(page);
    await page.goto('/comercial/clientes');

    // Criar novo cliente
    await page.getByRole('button', { name: 'Cliente', exact: true }).click();
    const createDialog = page.getByRole('dialog');
    await expect(createDialog).toBeVisible();
    await expect(
      createDialog.getByText(/whatsapp|chave pix|selo vip/i),
    ).toHaveCount(0);
    await assertStrictSlice5A11y(
      page,
      `Sheet Novo cliente (${testInfo.project.name})`,
    );

    await createDialog.getByLabel('Nome').fill('Fernanda Lima');
    await createDialog.getByLabel('Telefone (opcional)').fill('(11) 96666-3333');
    await createDialog
      .getByLabel('Observações (opcional)')
      .fill('Atendimento mensal');
    await createDialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(createDialog).toBeHidden();
    await expect(
      page.getByText('Fernanda Lima', { exact: true }),
    ).toBeVisible();

    const postClient = controller
      .getMutations()
      .find(
        (m) =>
          m.method === 'POST' && m.pathname === '/api/v1/commercial/clients',
      );
    expect(postClient?.idempotencyKey).toBeTruthy();

    // Abrir ficha de cliente com fiado em aberto (Carlos Mendes)
    await page.getByRole('button', { name: /Carlos Mendes/i }).click();
    const detailDialog = page.getByRole('dialog');
    await expect(detailDialog).toBeVisible();
    await expect(detailDialog).toContainText('Recebido acumulado');
    await expect(detailDialog).toContainText('R$ 200,00');
    await expect(detailDialog).toContainText('Fiado em aberto');
    await expect(detailDialog).toContainText('R$ 300,00');
    await expect(detailDialog).toContainText('Histórico de vendas (1)');
    await expect(detailDialog).toContainText('2× Mentoria Individual');

    await assertStrictSlice5A11y(
      page,
      `Ficha do cliente (${testInfo.project.name})`,
    );

    // Editar cliente a partir da ficha
    await detailDialog.getByRole('button', { name: 'Editar cliente' }).click();
    const editDialog = page.getByRole('dialog');
    await expect(
      editDialog.getByRole('heading', { name: 'Editar cliente' }),
    ).toBeVisible();
    await editDialog.getByLabel('Nome').fill('Carlos Mendes Silva');
    await editDialog.getByRole('button', { name: 'Salvar' }).click();
    await expect(editDialog).toBeHidden();
    await expect(
      page.getByText('Carlos Mendes Silva', { exact: true }),
    ).toBeVisible();
  });

  test('Vendas à vista/fiado, atalho global + → Nova Venda, amortização parcial/total, bloqueio SALE_TOTAL_BELOW_PAID, estorno de amortização e reflexo no Extrato', async ({
    page,
  }, testInfo) => {
    const controller = await mockSlice5CommercialApi(page);
    await page.goto('/comercial/vendas');

    // 1. Atalho global "+" -> "Nova Venda" (UX-IA-001) + criação inline de cliente
    if (testInfo.project.name === 'iphone-390') {
      await page.getByRole('button', { name: 'Nova ação rápida' }).click();
    } else {
      await page.getByRole('button', { name: 'Ação rápida' }).click();
    }
    const quickDialog = page.getByRole('dialog');
    await expect(quickDialog).toBeVisible();
    await quickDialog.getByRole('button', { name: /Nova Venda/i }).click();

    const saleDialog = page.getByRole('dialog');
    await expect(
      saleDialog.getByRole('heading', { name: 'Nova venda' }),
    ).toBeVisible();

    // Criação inline de cliente sem empilhar modais (AUD-UX-010)
    await saleDialog.getByRole('button', { name: '+ Novo cliente' }).click();
    await saleDialog.getByLabel('Nome do novo cliente').fill('Patrícia Rocha');
    await saleDialog.getByRole('button', { name: 'Adicionar' }).click();
    await expect(
      saleDialog.getByLabel('Nome do novo cliente'),
    ).toHaveCount(0);

    // Incluir item do catálogo (Consultoria Estratégica R$ 450,00)
    await saleDialog.getByRole('button', { name: '+ Incluir' }).click();
    await expect(saleDialog).toContainText('Consultoria Estratégica');
    await expect(saleDialog).toContainText('R$ 450,00');

    await assertStrictSlice5A11y(
      page,
      `Sheet Nova venda à vista (${testInfo.project.name})`,
    );

    // Salva venda à vista
    await saleDialog.getByRole('button', { name: 'Salvar venda' }).click();
    await expect(saleDialog).toBeHidden();
    await expect(page.getByText('Patrícia Rocha')).toBeVisible();

    const createCashMutation = controller
      .getMutations()
      .find(
        (m) =>
          m.method === 'POST' && m.pathname === '/api/v1/commercial/sales',
      );
    expect(createCashMutation?.idempotencyKey).toBeTruthy();
    expect(createCashMutation?.body?.paymentMode).toBe('cash');

    // 2. Abrir fiado em aberto do Carlos Mendes (Total R$ 500,00 | Pago R$ 200,00 | Falta R$ 300,00)
    await page.getByRole('button', { name: /Carlos Mendes/i }).click();
    const editFiadoDialog = page.getByRole('dialog');
    await expect(
      editFiadoDialog.getByRole('heading', { name: 'Editar venda' }),
    ).toBeVisible();
    await expect(editFiadoDialog).toContainText('Saldo em aberto (fiado)');
    await expect(editFiadoDialog).toContainText('R$ 300,00');

    // 3. Testar trava BR-007 (SALE_TOTAL_BELOW_PAID): tentar reduzir preço para R$ 50,00 x 2 = R$ 100,00 (< R$ 200,00 já pago)
    const unitPriceInput = editFiadoDialog.getByLabel('Preço unitário');
    await unitPriceInput.click();
    await unitPriceInput.press('Delete');
    await unitPriceInput.pressSequentially('5000');

    await expect(editFiadoDialog.getByRole('alert')).toContainText(
      /menor que o valor já amortizado/i,
    );
    await editFiadoDialog.getByRole('button', { name: 'Salvar venda' }).click();
    // Continua aberto e sem enviar PATCH inválido
    await expect(editFiadoDialog).toBeVisible();
    const patchOnBelowPaid = controller
      .getMutations()
      .filter(
        (m) =>
          m.method === 'PATCH' &&
          m.pathname === `/api/v1/commercial/sales/${SLICE5_IDS.saleFiadoOpen}`,
      );
    expect(patchOnBelowPaid).toHaveLength(0);

    // 4. Registrar amortização parcial de R$ 150,00 no fiado do Carlos
    await editFiadoDialog
      .getByRole('button', { name: 'Amortizar fiado' })
      .click();
    const amortDialog = page.getByRole('dialog');
    await expect(
      amortDialog.getByRole('heading', { name: 'Registrar amortização' }),
    ).toBeVisible();
    await assertStrictSlice5A11y(
      page,
      `Sheet Registrar amortização (${testInfo.project.name})`,
    );

    const amortInput = amortDialog.getByLabel('Valor recebido agora');
    await amortInput.click();
    await amortInput.press('Delete');
    await amortInput.pressSequentially('15000');
    await amortDialog.getByRole('button', { name: 'Confirmar' }).click();
    await expect(amortDialog).toBeHidden();

    // Saldo restante do Carlos caiu de R$ 300,00 para R$ 150,00
    await expect(page.getByText('Falta R$ 150,00')).toBeVisible();

    // 5. Conferir reflexo no Extrato em regime de caixa (/extrato)
    await page.goto('/extrato');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Extrato' }),
    ).toBeVisible();
    await expect(
      page.getByText('Venda · Patrícia Rocha', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Amortização fiado · Carlos Mendes', { exact: true }).first(),
    ).toBeVisible();
    // Fiado não pago do Lucas NÃO aparece no extrato
    await expect(page.getByText(/Lucas Ferreira/i)).toHaveCount(0);

    // 6. Voltar para /comercial/vendas, quitar totalmente o fiado do Lucas (amortização total) e estornar amortização do Carlos
    await page.goto('/comercial/vendas');
    await page.getByRole('button', { name: /Lucas Ferreira/i }).click();
    const lucasDialog = page.getByRole('dialog');
    await expect(lucasDialog).toContainText('Saldo em aberto (fiado)');
    await expect(lucasDialog).toContainText('R$ 360,00');
    await lucasDialog.getByRole('button', { name: 'Amortizar fiado' }).click();
    const fullAmortDialog = page.getByRole('dialog');
    await expect(
      fullAmortDialog.getByRole('heading', { name: 'Registrar amortização' }),
    ).toBeVisible();
    // Valor padrão já vem preenchido com o saldo restante integral (R$ 360,00)
    await fullAmortDialog.getByRole('button', { name: 'Confirmar' }).click();
    await expect(fullAmortDialog).toBeHidden();
    await expect(page.getByText('Vencido · R$ 360,00')).toHaveCount(0);

    // Estornar uma amortização do Carlos
    await page.getByRole('button', { name: /Carlos Mendes/i }).click();
    const reverseDialog = page.getByRole('dialog');
    await expect(reverseDialog).toContainText('Amortizações registradas (2)');
    await reverseDialog.getByRole('button', { name: 'Estornar' }).first().click();
    await holdButton(
      page,
      reverseDialog.getByRole('button', { name: 'Confirmar estorno' }),
    );
    await expect(reverseDialog).toContainText('Amortizações registradas (1)');

    const deleteAmortMutation = controller
      .getMutations()
      .find(
        (m) =>
          m.method === 'DELETE' && m.pathname.includes('/amortizations/'),
      );
    expect(deleteAmortMutation?.idempotencyKey).toBeTruthy();

    // 7. Criar nova venda Fiado pelo botão "+ Venda"
    await page.keyboard.press('Escape');
    await expect(reverseDialog).toBeHidden();
    await page.getByRole('button', { name: 'Venda', exact: true }).click();
    const fiadoSaleDialog = page.getByRole('dialog');
    await expect(
      fiadoSaleDialog.getByRole('heading', { name: 'Nova venda' }),
    ).toBeVisible();
    await fiadoSaleDialog.getByRole('button', { name: '+ Incluir' }).click();
    await fiadoSaleDialog.getByRole('radio', { name: /Fiado/i }).click();
    await assertStrictSlice5A11y(
      page,
      `Sheet Nova venda fiado (${testInfo.project.name})`,
    );
    await fiadoSaleDialog.getByRole('button', { name: 'Salvar venda' }).click();
    await expect(fiadoSaleDialog).toBeHidden();

    const createFiadoMutation = controller
      .getMutations()
      .find(
        (m) =>
          m.method === 'POST' &&
          m.pathname === '/api/v1/commercial/sales' &&
          m.body?.paymentMode === 'credit_fiado',
      );
    expect(createFiadoMutation?.idempotencyKey).toBeTruthy();
  });

  test('Estados transversais: vazio, erro com Tentar novamente e Modo Comercial desativado (UX-SCR-000)', async ({
    page,
  }, testInfo) => {
    // Estado vazio
    const controller = await mockSlice5CommercialApi(page, {
      scenario: 'empty',
    });
    await page.goto('/comercial');
    await expect(
      page.getByText('Nenhuma movimentação comercial no período'),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Registrar venda' }),
    ).toBeVisible();
    await assertStrictSlice5A11y(
      page,
      `/comercial estado vazio (${testInfo.project.name})`,
    );

    // Estado de erro -> Tentar novamente -> recupera estado normal
    controller.setScenario('error');
    await page.goto('/comercial');
    await expect(
      page.getByText('Erro ao carregar o Raio-X comercial'),
    ).toBeVisible();
    await expect(
      page.getByText('Nenhum dado foi alterado. Tente novamente.'),
    ).toBeVisible();

    controller.setScenario('normal');
    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(page.getByLabel('Indicadores comerciais')).toBeVisible();

    // Modo comercial desativado
    await mockSlice5CommercialApi(page, {
      user: { businessModeEnabled: false },
    });
    await page.goto('/comercial');
    await expect(page.getByText('Modo comercial desativado')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Ir para Configurações' }),
    ).toBeVisible();
  });
});
