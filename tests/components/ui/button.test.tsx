import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button, PlusIcon } from '@web/components/ui';
import { expectNoA11yViolations } from './a11y';

afterEach(() => {
  cleanup();
});

describe('Button (DS-COMP-001)', () => {
  it('renderiza variantes com resposta tátil imediata e sem violações axe-core', async () => {
    const { container } = render(
      <div>
        <Button variant="primary">Confirmar</Button>
        <Button variant="inverted">Continuar com Google</Button>
        <Button variant="row-action">Pagar</Button>
        <Button variant="secondary">Cancelar</Button>
        <Button variant="ghost">Ver faturas</Button>
        <Button variant="destructive">Excluir só esta</Button>
        <Button variant="fab" aria-label="Nova ação rápida">
          <PlusIcon size={20} />
        </Button>
      </div>,
    );

    const primary = screen.getByRole('button', { name: 'Confirmar' });
    const inverted = screen.getByRole('button', { name: 'Continuar com Google' });
    const rowAction = screen.getByRole('button', { name: 'Pagar' });
    const fab = screen.getByRole('button', { name: 'Nova ação rápida' });
    expect(primary).toHaveClass('pressable', 'bg-accent-solid', 'text-text-on-accent');
    expect(fab).toHaveClass('bg-accent-solid', 'text-text-on-accent');
    expect(inverted).toHaveClass('bg-text-primary', 'text-surface-canvas');
    expect(rowAction).toHaveClass('bg-surface-row-action');
    expect(rowAction).not.toHaveClass('bg-semantic-positive');

    await expectNoA11yViolations(container);
  });

  it('trava imediatamente contra duplo clique enquanto mutação assíncrona está em andamento', async () => {
    const user = userEvent.setup();
    let resolveAction!: () => void;
    const asyncHandler = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveAction = resolve;
        }),
    );

    render(
      <Button
        variant="primary"
        submittingLabel="Salvando…"
        onClick={asyncHandler}
      >
        Salvar
      </Button>,
    );

    const button = screen.getByRole('button', { name: 'Salvar' });
    await user.click(button);

    expect(asyncHandler).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveTextContent('Salvando…');

    // Tentativa de duplo clique imediato não pode disparar novamente
    await user.click(button);
    expect(asyncHandler).toHaveBeenCalledTimes(1);

    resolveAction();

    await waitFor(() => {
      expect(button).not.toBeDisabled();
      expect(button).not.toHaveAttribute('aria-busy');
      expect(button).toHaveTextContent('Salvar');
    });
  });

  it('respeita prop submitting externa e não dispara eventos quando desabilitado', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <Button submitting submittingLabel="Processando…" onClick={onClick}>
        Quitar lote
      </Button>,
    );

    const button = screen.getByRole('button', { name: 'Processando…' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');

    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});
