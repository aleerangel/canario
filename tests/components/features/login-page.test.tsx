import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BRAND_MARK_BODY_PATH,
  BRAND_MARK_WING_PATH,
} from '@web/components/ui';
import { LoginPage } from '@web/features/auth/login-page';
import { expectNoA11yViolations } from '../ui/a11y';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Tela /entrar — Google OAuth e erro 403 FORBIDDEN_USER (UX-SCR-007)', () => {
  it('renderiza marca Canário com BrandMark, botão Google OAuth e passa axe-core', async () => {
    const { container } = render(<LoginPage onRedirect={vi.fn()} />);

    const brandSvg = container.querySelector('svg[viewBox="0 0 512 512"]');
    expect(brandSvg).toBeInTheDocument();
    expect(brandSvg).toHaveAttribute('aria-hidden', 'true');
    const paths = Array.from(brandSvg?.querySelectorAll('path') ?? []).map(
      (node) => node.getAttribute('d'),
    );
    expect(paths).toContain(BRAND_MARK_BODY_PATH);
    expect(paths).toContain(BRAND_MARK_WING_PATH);
    expect(container.querySelector('.brand-mark-gradient')).not.toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Canário' })).toBeInTheDocument();
    expect(
      screen.getByText('Clareza diária do seu caixa, caixinhas e cartões.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Continuar com Google' }),
    ).toBeEnabled();

    await expectNoA11yViolations(container);
  });

  it('aciona estado submitting com trava contra duplo clique e preserva returnTo sanitizado', async () => {
    const user = userEvent.setup();
    const onRedirect = vi.fn();

    render(<LoginPage returnTo="/carteira/cartoes" onRedirect={onRedirect} />);

    const button = screen.getByRole('button', { name: 'Continuar com Google' });
    await user.click(button);

    expect(onRedirect).toHaveBeenCalledTimes(1);
    expect(onRedirect).toHaveBeenCalledWith(
      '/api/v1/auth/google?returnTo=%2Fcarteira%2Fcartoes',
    );
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Conectando…');
  });

  it('exibe bloqueio explícito para 403 FORBIDDEN_USER e passa axe-core', async () => {
    const { container } = render(
      <LoginPage errorCode="FORBIDDEN_USER" onRedirect={vi.fn()} />,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Acesso não autorizado');
    expect(alert).toHaveTextContent(
      'Esta conta Google não está liberada para acessar o Canário.',
    );

    await expectNoA11yViolations(container);
  });

  it('exibe alerta claro quando errorCode é UNAUTHORIZED', () => {
    render(<LoginPage errorCode="UNAUTHORIZED" onRedirect={vi.fn()} />);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível concluir o acesso');
  });

  it('exibe banner offline e desabilita login Google quando sem conexão', () => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);

    render(<LoginPage onRedirect={vi.fn()} />);

    expect(screen.getByRole('status')).toHaveTextContent('Offline');
    expect(
      screen.getByRole('button', { name: 'Continuar com Google' }),
    ).toBeDisabled();
  });
});
