import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HoldToDeleteButton, TrashIcon } from '@web/components/ui';
import { expectNoA11yViolations } from './a11y';

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('HoldToDeleteButton (DS-COMP-001 / CR-011)', () => {
  it('renderiza com nome acessível limpo, dica sr-only, classes iOS PWA e zero violações axe-core em idle e holding', async () => {
    const onConfirm = vi.fn();
    const { container } = render(
      <HoldToDeleteButton
        holdDurationMs={5000}
        leftIcon={<TrashIcon size={16} />}
        onConfirm={onConfirm}
      >
        Confirmar exclusão
      </HoldToDeleteButton>,
    );

    const button = screen.getByRole('button', { name: 'Confirmar exclusão' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveAttribute('data-state', 'idle');
    expect(button).toHaveAttribute('data-hold-progress', '0');
    expect(button).toHaveAccessibleDescription('Mantenha pressionado para confirmar');
    expect(button).toHaveClass(
      'select-none',
      'touch-none',
      'min-h-11',
      'bg-semantic-danger-soft',
      'border-semantic-danger-border',
    );

    await expectNoA11yViolations(container);

    fireEvent.pointerDown(button, {
      button: 0,
      isPrimary: true,
      pointerId: 1,
      pointerType: 'touch',
    });
    expect(button).toHaveAttribute('data-state', 'holding');

    await expectNoA11yViolations(container);

    fireEvent.pointerUp(button, { pointerId: 1 });
    expect(button).toHaveAttribute('data-state', 'idle');
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('nunca dispara onConfirm em clique/toque simples (< holdDurationMs) nem com botão direito', () => {
    vi.useFakeTimers();
    const onConfirm = vi.fn();

    render(
      <HoldToDeleteButton holdDurationMs={1000} onConfirm={onConfirm}>
        Excluir
      </HoldToDeleteButton>,
    );

    const button = screen.getByRole('button', { name: 'Excluir' });

    // Clique simples direto
    const clickEvent = createEvent.click(button);
    fireEvent(button, clickEvent);
    expect(clickEvent.defaultPrevented).toBe(true);
    expect(onConfirm).not.toHaveBeenCalled();

    // Toque curto (< 1000 ms)
    fireEvent.pointerDown(button, {
      button: 0,
      isPrimary: true,
      pointerId: 1,
      pointerType: 'touch',
    });
    act(() => {
      vi.advanceTimersByTime(450);
    });
    expect(button).toHaveAttribute('data-state', 'holding');
    expect(Number(button.getAttribute('data-hold-progress'))).toBeGreaterThan(0);

    fireEvent.pointerUp(button, { pointerId: 1 });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(button).toHaveAttribute('data-state', 'idle');
    expect(button).toHaveAttribute('data-hold-progress', '0');
    expect(onConfirm).not.toHaveBeenCalled();

    // Botão secundário do mouse não inicia hold
    fireEvent.pointerDown(button, {
      button: 2,
      isPrimary: true,
      pointerId: 2,
      pointerType: 'mouse',
    });
    expect(button).toHaveAttribute('data-state', 'idle');
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('cancela imediatamente sem efeito colateral em pointerleave, pointercancel, blur, Escape e arrasto excessivo', () => {
    vi.useFakeTimers();
    const onConfirm = vi.fn();

    render(
      <HoldToDeleteButton holdDurationMs={1000} onConfirm={onConfirm}>
        Excluir conta
      </HoldToDeleteButton>,
    );

    const button = screen.getByRole('button', { name: 'Excluir conta' });

    const cancelScenarios: Array<{
      name: string;
      triggerCancel: () => void;
    }> = [
      {
        name: 'pointerleave',
        triggerCancel: () => fireEvent.pointerLeave(button, { pointerId: 1 }),
      },
      {
        name: 'pointercancel',
        triggerCancel: () => fireEvent.pointerCancel(button, { pointerId: 1 }),
      },
      {
        name: 'blur',
        triggerCancel: () => fireEvent.blur(button),
      },
      {
        name: 'Escape',
        triggerCancel: () => fireEvent.keyDown(button, { key: 'Escape' }),
      },
      {
        name: 'pointermove > 12px',
        triggerCancel: () =>
          fireEvent.pointerMove(button, {
            pointerId: 1,
            clientX: 40,
            clientY: 40,
          }),
      },
    ];

    for (const scenario of cancelScenarios) {
      fireEvent.pointerDown(button, {
        button: 0,
        isPrimary: true,
        pointerId: 1,
        pointerType: 'touch',
        clientX: 10,
        clientY: 10,
      });
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(button, scenario.name).toHaveAttribute('data-state', 'holding');

      scenario.triggerCancel();
      expect(button, scenario.name).toHaveAttribute('data-state', 'idle');
      expect(button, scenario.name).toHaveAttribute('data-hold-progress', '0');

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(onConfirm, scenario.name).not.toHaveBeenCalled();
    }
  });

  it('completa 100% via ponteiro, dispara onConfirm 1 vez, trava durante promessa pendente (BR-012) e ignora cliques subsequentes', async () => {
    vi.useFakeTimers();
    let resolveConfirm!: () => void;
    const onConfirm = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveConfirm = resolve;
        }),
    );

    render(
      <HoldToDeleteButton
        holdDurationMs={1000}
        holdingLabel="Segurando…"
        submittingLabel="Excluindo…"
        onConfirm={onConfirm}
      >
        Confirmar exclusão
      </HoldToDeleteButton>,
    );

    const button = screen.getByRole('button', { name: 'Confirmar exclusão' });

    fireEvent.pointerDown(button, {
      button: 0,
      isPrimary: true,
      pointerId: 1,
      pointerType: 'mouse',
    });
    expect(button).toHaveAttribute('data-state', 'holding');
    expect(button).toHaveTextContent('Segurando…');

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveAttribute('data-state', 'submitting');
    expect(button).toHaveTextContent('Excluindo…');

    // Soltar ponteiro + click nativo subsequente + nova tentativa de hold não disparam novamente
    fireEvent.pointerUp(button, { pointerId: 1 });
    fireEvent.click(button);
    fireEvent.pointerDown(button, {
      button: 0,
      isPrimary: true,
      pointerId: 2,
      pointerType: 'mouse',
    });
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
    resolveConfirm();

    await waitFor(() => {
      expect(button).not.toBeDisabled();
      expect(button).not.toHaveAttribute('aria-busy');
      expect(button).toHaveAttribute('data-state', 'idle');
      expect(button).toHaveAttribute('data-hold-progress', '0');
      expect(button).toHaveTextContent('Confirmar exclusão');
    });
  });

  it('opera 100% por teclado (Space e Enter, ignorando repeat) e cancela ao soltar antes ou pressionar Escape', () => {
    vi.useFakeTimers();
    const onConfirm = vi.fn();

    render(
      <HoldToDeleteButton holdDurationMs={1000} onConfirm={onConfirm}>
        Excluir lançamento
      </HoldToDeleteButton>,
    );

    const button = screen.getByRole('button', { name: 'Excluir lançamento' });

    // Space solto antes de 100% cancela
    const spaceDown = createEvent.keyDown(button, { key: ' ', repeat: false });
    fireEvent(button, spaceDown);
    expect(spaceDown.defaultPrevented).toBe(true);
    expect(button).toHaveAttribute('data-state', 'holding');

    // Eventos repeat não reiniciam nem duplicam
    fireEvent.keyDown(button, { key: ' ', repeat: true });
    act(() => {
      vi.advanceTimersByTime(400);
    });
    fireEvent.keyUp(button, { key: ' ' });
    expect(button).toHaveAttribute('data-state', 'idle');
    expect(button).toHaveAttribute('data-hold-progress', '0');

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onConfirm).not.toHaveBeenCalled();

    // Enter cancelado via Escape
    fireEvent.keyDown(button, { key: 'Enter', repeat: false });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(button).toHaveAttribute('data-state', 'idle');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onConfirm).not.toHaveBeenCalled();

    // Completar com Space segurando 1000ms
    fireEvent.keyDown(button, { key: ' ', repeat: false });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    fireEvent.keyDown(button, { key: ' ', repeat: true });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);

    // Completar com Enter segurando 1000ms
    fireEvent.keyDown(button, { key: 'Enter', repeat: false });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it('cancela timers ao desmontar durante o hold sem disparar onConfirm', () => {
    vi.useFakeTimers();
    const onConfirm = vi.fn();

    const { unmount } = render(
      <HoldToDeleteButton holdDurationMs={1000} onConfirm={onConfirm}>
        Excluir item
      </HoldToDeleteButton>,
    );

    const button = screen.getByRole('button', { name: 'Excluir item' });
    fireEvent.pointerDown(button, {
      button: 0,
      isPrimary: true,
      pointerId: 1,
      pointerType: 'touch',
    });
    act(() => {
      vi.advanceTimersByTime(600);
    });

    unmount();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('previne menu de contexto nativo (iOS Safari / desktop)', () => {
    const onConfirm = vi.fn();
    render(
      <HoldToDeleteButton onConfirm={onConfirm}>Excluir</HoldToDeleteButton>,
    );

    const button = screen.getByRole('button', { name: 'Excluir' });
    const contextMenuEvent = createEvent.contextMenu(button);
    fireEvent(button, contextMenuEvent);

    expect(contextMenuEvent.defaultPrevented).toBe(true);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
