import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AppShell,
  AppShellHeaderLeft,
  AppShellHeaderRight,
  BRAND_MARK_BODY_PATH,
  MonthPicker,
} from '@web/components/ui';
import { expectNoA11yViolations } from './a11y';

afterEach(() => {
  cleanup();
});

describe('AppShell responsivo único (UX-IA-001 / UX-IA-002)', () => {
  it('renderiza Sidebar Desktop, Barra Inferior Mobile com 4 abas + FAB e passa axe-core', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    const onQuickAction = vi.fn();

    const { container } = render(
      <AppShell
        currentPath="/painel"
        onNavigate={onNavigate}
        onQuickAction={onQuickAction}
        commercialEnabled
        unreadNotifications={2}
        user={{ name: 'Alexandre', initials: 'AR' }}
      >
        <h1>Painel</h1>
      </AppShell>,
    );

    const mobileNav = screen.getByRole('navigation', {
      name: 'Navegação inferior',
    });
    const painelTab = within(mobileNav).getByRole('button', { name: 'Painel' });
    const extratoTab = within(mobileNav).getByRole('button', { name: 'Extrato' });
    const carteiraTab = within(mobileNav).getByRole('button', {
      name: 'Carteira',
    });
    const planejarTab = within(mobileNav).getByRole('button', {
      name: 'Planejar',
    });

    expect(painelTab).toHaveAttribute('aria-current', 'page');
    expect(painelTab).toHaveClass(
      'min-h-11',
      'text-xs',
      'font-extrabold',
      'text-accent-interactive',
    );
    const painelIcon = painelTab.querySelector('svg');
    expect(painelIcon).toHaveAttribute('width', '20');
    expect(painelIcon).toHaveAttribute('height', '20');
    expect(painelIcon).toHaveAttribute('stroke-width', '2.5');

    for (const inactiveTab of [extratoTab, carteiraTab, planejarTab]) {
      expect(inactiveTab).not.toHaveAttribute('aria-current');
      expect(inactiveTab).toHaveClass(
        'min-h-11',
        'text-xs',
        'font-bold',
        'text-text-secondary',
      );
      const icon = inactiveTab.querySelector('svg');
      expect(icon).toHaveAttribute('width', '20');
      expect(icon).toHaveAttribute('height', '20');
      expect(icon).toHaveAttribute('stroke-width', '2.3');
    }

    const fab = within(mobileNav).getByRole('button', {
      name: 'Nova ação rápida',
    });
    expect(fab).toHaveClass(
      'pressable',
      '-mt-3.5',
      'h-[52px]',
      'w-[52px]',
      'rounded-[16px]',
      'p-[1.5px]',
      'fab-brand-ring',
    );
    const fabBrandMark = fab.querySelector('svg[viewBox="72 96 368 340"]');
    expect(fabBrandMark).toBeInTheDocument();
    expect(fabBrandMark).toHaveAttribute('aria-hidden', 'true');
    expect(
      fabBrandMark?.querySelector(`path[d="${BRAND_MARK_BODY_PATH}"]`),
    ).toBeInTheDocument();

    const fabBadge = fab.querySelector('span[aria-hidden="true"]');
    expect(fabBadge).toBeInTheDocument();
    expect(fabBadge).toHaveClass(
      'bg-accent-solid',
      'text-text-on-accent',
      'h-[18px]',
      'w-[18px]',
      'left-1/2',
      '-translate-x-1/2',
      '-bottom-2',
      'ring-2',
      'ring-surface-chrome',
    );
    expect(fabBadge?.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    );

    await user.click(fab);
    expect(onQuickAction).toHaveBeenCalledTimes(1);

    const sidebar = screen.getByRole('complementary', {
      name: 'Navegação principal',
    });
    expect(sidebar).toHaveClass('h-dvh');
    expect(sidebar).not.toHaveClass('max-h-[760px]');

    const brandMark = sidebar.querySelector('svg[viewBox="0 0 512 512"]');
    expect(brandMark).toBeInTheDocument();
    expect(brandMark).toHaveAttribute('aria-hidden', 'true');
    expect(brandMark?.querySelector(`path[d="${BRAND_MARK_BODY_PATH}"]`)).toBeInTheDocument();
    expect(within(sidebar).queryByText('C')).not.toBeInTheDocument();

    expect(
      within(sidebar).getByRole('button', { name: 'Ação rápida' }),
    ).toHaveClass('bg-accent-solid', 'text-text-on-accent');
    expect(container.querySelector('.max-w-\\[1360px\\]')).toBeInTheDocument();

    await user.click(within(mobileNav).getByRole('button', { name: 'Extrato' }));
    expect(onNavigate).toHaveBeenCalledWith('/extrato');

    expect(
      screen.getByRole('button', { name: 'Notificações (2 não lidas)' }),
    ).toBeInTheDocument();

    await expectNoA11yViolations(container);
  });

  it('oculta grupo Comercial e atalho Vendas quando commercialEnabled=false preservando as 4 abas mobile', () => {
    render(
      <AppShell
        currentPath="/carteira"
        onNavigate={vi.fn()}
        onQuickAction={vi.fn()}
        commercialEnabled={false}
      >
        <h1>Carteira</h1>
      </AppShell>,
    );

    expect(
      screen.queryByRole('button', { name: 'Raio-X & Vendas' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Abrir módulo de Vendas e Fiados' }),
    ).not.toBeInTheDocument();

    const mobileNav = screen.getByRole('navigation', {
      name: 'Navegação inferior',
    });
    expect(mobileNav).toHaveClass('pt-1.5', 'safe-area-bottom-nav');
    expect(within(mobileNav).getAllByRole('button')).toHaveLength(5); // 4 abas + FAB
  });

  it('projeta AppShellHeaderLeft e AppShellHeaderRight no <header> global mantendo cabeçalho e barra compactos no mobile', async () => {
    const user = userEvent.setup();
    const onPrevious = vi.fn();
    const onNext = vi.fn();
    const onWrapped = vi.fn();

    const { container } = render(
      <AppShell
        currentPath="/painel"
        onNavigate={vi.fn()}
        onQuickAction={vi.fn()}
        commercialEnabled
        unreadNotifications={1}
      >
        <AppShellHeaderLeft>
          <MonthPicker
            label="Dez 2026"
            onPrevious={onPrevious}
            onNext={onNext}
          />
        </AppShellHeaderLeft>
        <AppShellHeaderRight>
          <button type="button" onClick={onWrapped}>
            Retrospectiva
          </button>
        </AppShellHeaderRight>
        <h1 className="sr-only">Painel</h1>
        <p>Conteúdo principal</p>
      </AppShell>,
    );

    const header = container.querySelector('header');
    expect(header).not.toBeNull();
    expect(header).toHaveClass('px-4', 'pt-2', 'pb-1.5', 'lg:px-8', 'lg:pt-6', 'lg:pb-3');

    const main = container.querySelector('main');
    expect(main).toHaveClass('pb-24', 'lg:pb-12');

    // MonthPicker e ação direita projetados dentro do <header> global
    const headerScope = within(header as HTMLElement);
    expect(headerScope.getByText('Dez 2026')).toBeInTheDocument();
    expect(
      headerScope.getByRole('button', { name: 'Retrospectiva' }),
    ).toBeInTheDocument();
    expect(
      headerScope.getByRole('button', { name: 'Abrir módulo de Vendas e Fiados' }),
    ).toHaveClass('h-9', 'px-2.5');
    expect(
      headerScope.getByRole('button', { name: 'Notificações (1 não lidas)' }),
    ).toHaveClass('h-9', 'w-9', 'lg:h-11', 'lg:w-11');
    expect(
      headerScope.getByRole('button', { name: 'Configurações' }),
    ).toHaveClass('h-9', 'w-9');

    // Eventos funcionam normalmente através do portal
    await user.click(headerScope.getByRole('button', { name: 'Mês anterior' }));
    await user.click(headerScope.getByRole('button', { name: 'Próximo mês' }));
    await user.click(headerScope.getByRole('button', { name: 'Retrospectiva' }));
    expect(onPrevious).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onWrapped).toHaveBeenCalledTimes(1);

    await expectNoA11yViolations(container);
  });

  it('mantém compatibilidade com props headerLeft/headerRight e fallback inline fora do AppShell', () => {
    const { container } = render(
      <AppShell
        currentPath="/extrato"
        onNavigate={vi.fn()}
        onQuickAction={vi.fn()}
        headerLeft={<h1>Extrato</h1>}
        headerRight={<span>Filtro ativo</span>}
      >
        <p>Lista</p>
      </AppShell>,
    );

    const header = container.querySelector('header') as HTMLElement;
    expect(within(header).getByRole('heading', { name: 'Extrato' })).toBeInTheDocument();
    expect(within(header).getByText('Filtro ativo')).toBeInTheDocument();

    cleanup();

    render(
      <div>
        <AppShellHeaderLeft>
          <h1>Isolado</h1>
        </AppShellHeaderLeft>
        <AppShellHeaderRight>
          <button type="button">Ação isolada</button>
        </AppShellHeaderRight>
      </div>,
    );

    expect(screen.getByRole('heading', { name: 'Isolado' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ação isolada' })).toBeInTheDocument();
  });
});
