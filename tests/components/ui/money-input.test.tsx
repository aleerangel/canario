import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MoneyInput,
  formatCentsToBRL,
  formatCentsToBRLInput,
  parsePastedMoneyToCents,
} from '@web/components/ui';
import { expectNoA11yViolations } from './a11y';

afterEach(() => {
  cleanup();
});

function ControlledMoneyInput({
  initialCents = 0,
  error,
}: {
  initialCents?: number;
  error?: string;
}) {
  const [cents, setCents] = useState(initialCents);
  return (
    <div>
      <MoneyInput
        label="Valor do lançamento"
        valueCents={cents}
        onValueChange={setCents}
        error={error}
      />
      <output data-testid="raw-cents">{cents}</output>
    </div>
  );
}

describe('MoneyInput (DS-COMP-002)', () => {
  it('aplica separador decimal fixo em centavos inteiros da direita para a esquerda', async () => {
    const user = userEvent.setup();
    const { container } = render(<ControlledMoneyInput />);

    const input = screen.getByLabelText('Valor do lançamento');
    expect(input).toHaveValue('0,00');
    expect(input).toHaveAttribute('inputmode', 'numeric');
    expect(input).toHaveClass('money-value', 'text-2xl');
    expect(input).not.toHaveClass('text-sm', 'text-base');

    await user.type(input, '1');
    expect(input).toHaveValue('0,01');
    expect(screen.getByTestId('raw-cents')).toHaveTextContent('1');

    await user.type(input, '0');
    expect(input).toHaveValue('0,10');
    expect(screen.getByTestId('raw-cents')).toHaveTextContent('10');

    await user.type(input, '0');
    expect(input).toHaveValue('1,00');
    expect(screen.getByTestId('raw-cents')).toHaveTextContent('100');

    await user.keyboard('{Backspace}');
    expect(input).toHaveValue('0,10');
    expect(screen.getByTestId('raw-cents')).toHaveTextContent('10');

    await user.keyboard('{Delete}');
    expect(input).toHaveValue('0,00');
    expect(screen.getByTestId('raw-cents')).toHaveTextContent('0');

    await user.type(input, '125050');
    expect(input).toHaveValue('1.250,50');
    expect(screen.getByTestId('raw-cents')).toHaveTextContent('125050');

    await expectNoA11yViolations(container);
  });

  it('aceita colar valores formatados sem erro de ponto flutuante', () => {
    render(<ControlledMoneyInput />);
    const input = screen.getByLabelText('Valor do lançamento');

    fireEvent.paste(input, {
      clipboardData: {
        getData: () => 'R$ 1.250,50',
      },
    });

    expect(input).toHaveValue('1.250,50');
    expect(screen.getByTestId('raw-cents')).toHaveTextContent('125050');
  });

  it('exibe validação inline acessível com role alert e aria-invalid', async () => {
    const { container } = render(
      <ControlledMoneyInput
        initialCents={0}
        error="Informe um valor maior que zero."
      />,
    );

    const input = screen.getByLabelText('Valor do lançamento');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Informe um valor maior que zero.',
    );

    await expectNoA11yViolations(container);
  });

  it('formata e faz parse de centavos com precisão exata', () => {
    expect(formatCentsToBRLInput(0)).toBe('0,00');
    expect(formatCentsToBRLInput(125050)).toBe('1.250,50');
    expect(formatCentsToBRL(-34000)).toBe('-R$ 340,00');
    expect(parsePastedMoneyToCents('R$ 2.140,80')).toBe(214080);
    expect(parsePastedMoneyToCents('199.90')).toBe(19990);
    expect(parsePastedMoneyToCents('125050')).toBe(125050);
    expect(parsePastedMoneyToCents('abc')).toBeNull();
  });
});
