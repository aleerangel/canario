import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell, BRAND_MARK_BODY_PATH } from '@web/components/ui';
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
    expect(within(mobileNav).getByRole('button', { name: 'Painel' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(mobileNav).getByRole('button', { name: 'Extrato' })).toBeInTheDocument();
    expect(within(mobileNav).getByRole('button', { name: 'Carteira' })).toBeInTheDocument();
    expect(within(mobileNav).getByRole('button', { name: 'Planejar' })).toBeInTheDocument();

    const fab = within(mobileNav).getByRole('button', { name: 'Nova ação rápida' });
    expect(fab).toHaveClass('bg-accent-solid', 'text-text-on-accent');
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
    expect(within(mobileNav).getAllByRole('button')).toHaveLength(5); // 4 abas + FAB
  });
});
