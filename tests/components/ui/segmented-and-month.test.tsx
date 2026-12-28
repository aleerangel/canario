import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MonthPicker, SegmentedControl } from '@web/components/ui';
import { expectNoA11yViolations } from './a11y';

afterEach(() => {
  cleanup();
});

function SegmentedHarness() {
  const [kind, setKind] = useState<'expense' | 'income' | 'refund' | 'transfer'>('expense');
  return (
    <SegmentedControl
      label="Natureza do lançamento"
      showLabel
      fullWidth
      value={kind}
      onValueChange={setKind}
      options={[
        { value: 'expense', label: 'Despesa' },
        { value: 'income', label: 'Entrada' },
        { value: 'refund', label: 'Estorno', disabled: true },
        { value: 'transfer', label: 'Transferência' },
      ]}
    />
  );
}

describe('SegmentedControl (DS-COMP-003)', () => {
  it('suporta navegação completa por teclado (setas, Home, End) pulando opções desabilitadas e passa axe-core', async () => {
    const user = userEvent.setup();
    const { container } = render(<SegmentedHarness />);

    const group = screen.getByRole('radiogroup', { name: 'Natureza do lançamento' });
    expect(group).toBeInTheDocument();

    const expense = screen.getByRole('radio', { name: 'Despesa' });
    const income = screen.getByRole('radio', { name: 'Entrada' });
    const refund = screen.getByRole('radio', { name: 'Estorno' });
    const transfer = screen.getByRole('radio', { name: 'Transferência' });

    expect(expense).toHaveAttribute('aria-checked', 'true');
    expect(expense).toHaveAttribute('tabindex', '0');
    expect(income).toHaveAttribute('tabindex', '-1');
    expect(refund).toBeDisabled();

    expense.focus();
    await user.keyboard('{ArrowRight}');
    expect(income).toHaveAttribute('aria-checked', 'true');
    expect(income).toHaveFocus();

    // Pula opção desabilitada (Estorno) e vai direto para Transferência
    await user.keyboard('{ArrowRight}');
    expect(transfer).toHaveAttribute('aria-checked', 'true');
    expect(transfer).toHaveFocus();

    // Volta ao início com Home e vai ao fim com End
    await user.keyboard('{Home}');
    expect(expense).toHaveAttribute('aria-checked', 'true');
    expect(expense).toHaveFocus();

    await user.keyboard('{End}');
    expect(transfer).toHaveAttribute('aria-checked', 'true');
    expect(transfer).toHaveFocus();

    await user.keyboard('{ArrowLeft}');
    expect(income).toHaveAttribute('aria-checked', 'true');

    await expectNoA11yViolations(container);
  });

  it('aplica variante compacta (6m | 12m) e tom accent sem violações axe-core', async () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <SegmentedControl
        label="Período de evolução"
        size="sm"
        tone="accent"
        value="6m"
        onValueChange={onValueChange}
        options={[
          { value: '6m', label: '6m' },
          { value: '12m', label: '12m' },
        ]}
      />,
    );

    const opt6m = screen.getByRole('radio', { name: '6m' });
    expect(opt6m).toHaveClass('bg-accent-interactive-soft', 'text-text-primary');

    await expectNoA11yViolations(container);
  });
});

describe('MonthPicker (DS-COMP-003)', () => {
  it('renderiza pílula mensal responsiva compacta em mobile e expandida no desktop com tabular-nums, aria-labels descritivos e passa axe-core', async () => {
    const user = userEvent.setup();
    const onPrevious = vi.fn();
    const onNext = vi.fn();

    const { container } = render(
      <MonthPicker
        label="Out 2026"
        onPrevious={onPrevious}
        onNext={onNext}
      />,
    );

    const prevBtn = screen.getByRole('button', { name: 'Mês anterior' });
    const nextBtn = screen.getByRole('button', { name: 'Próximo mês' });
    const monthLabel = screen.getByText('Out 2026');

    expect(prevBtn).toHaveClass('h-8', 'w-8', 'lg:h-11', 'lg:w-11');
    expect(nextBtn).toHaveClass('h-8', 'w-8', 'lg:h-11', 'lg:w-11');
    expect(monthLabel).toHaveClass(
      'tabular-nums',
      'text-[13px]',
      'lg:text-sm',
      'min-w-[68px]',
      'lg:min-w-20',
    );
    expect(monthLabel).toHaveAttribute('aria-live', 'polite');

    await user.click(prevBtn);
    await user.click(nextBtn);
    expect(onPrevious).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);

    await expectNoA11yViolations(container);
  });

  it('respeita disablePrevious e disableNext', async () => {
    const user = userEvent.setup();
    const onPrevious = vi.fn();
    const onNext = vi.fn();

    render(
      <MonthPicker
        label="Dez 2026"
        onPrevious={onPrevious}
        onNext={onNext}
        disablePrevious
        disableNext
      />,
    );

    const prevBtn = screen.getByRole('button', { name: 'Mês anterior' });
    const nextBtn = screen.getByRole('button', { name: 'Próximo mês' });
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).toBeDisabled();

    await user.click(prevBtn);
    await user.click(nextBtn);
    expect(onPrevious).not.toHaveBeenCalled();
    expect(onNext).not.toHaveBeenCalled();
  });
});
