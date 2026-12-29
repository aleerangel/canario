import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  Badge,
  Button,
  Checkbox,
  ListRow,
  SearchIcon,
  Textarea,
  TextInput,
} from '@web/components/ui';
import { expectNoA11yViolations } from './a11y';

afterEach(() => {
  cleanup();
});

function SearchHarness() {
  const [query, setQuery] = useState('Supermercado');
  return (
    <TextInput
      label="Buscar lançamentos"
      srOnlyLabel
      type="search"
      value={query}
      onChange={(event) => setQuery(event.target.value)}
      placeholder="Buscar descrição, conta ou categoria..."
      leftIcon={<SearchIcon size={16} />}
      clearable
      clearLabel="Limpar busca"
      onClear={() => setQuery('')}
    />
  );
}

describe('Field / TextInput / Textarea (DS-COMP-002)', () => {
  it('associa <label> semântico, aplica min-w-0 / altura >= 44px e exibe erro inline acionável em semantic.danger', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();

    const { container } = render(
      <div className="space-y-4">
        <TextInput
          label="Descrição"
          required
          placeholder="Ex.: Aluguel Apartamento"
          error="Informe uma descrição para continuar."
          errorAction={
            <Button variant="ghost" size="sm" onClick={onAction}>
              Preencher sugestão
            </Button>
          }
        />

        <TextInput
          label="Data de vencimento"
          type="date"
          defaultValue="2026-10-25"
          hint="Usada no cálculo do Livre para gastar."
        />

        <Textarea
          label="Observação"
          placeholder="Detalhes opcionais..."
          error="Limite de 240 caracteres excedido."
        />
      </div>,
    );

    const descInput = screen.getByRole('textbox', { name: 'Descrição' });
    expect(descInput).toHaveAttribute('aria-invalid', 'true');
    expect(descInput).toHaveClass('min-w-0', 'text-base', 'lg:text-sm');
    expect(descInput).not.toHaveClass('text-sm');
    expect(descInput.parentElement).toHaveClass('min-h-11', 'min-w-0');

    const dateInput = screen.getByLabelText('Data de vencimento');
    expect(dateInput).toHaveAttribute('type', 'date');
    expect(dateInput).toHaveClass('tabular-nums', 'text-base', 'lg:text-sm');

    const textarea = screen.getByLabelText('Observação');
    expect(textarea).toHaveAttribute('aria-invalid', 'true');
    expect(textarea).toHaveClass('min-w-0', 'min-h-24', 'text-base', 'lg:text-sm');
    expect(textarea).not.toHaveClass('text-sm');

    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(2);
    expect(alerts[0]).toHaveClass('text-semantic-danger');

    await user.click(screen.getByRole('button', { name: 'Preencher sugestão' }));
    expect(onAction).toHaveBeenCalledTimes(1);

    await expectNoA11yViolations(container);
  });

  it('limpa campo de busca com botão acessível mantendo label semântico', async () => {
    const user = userEvent.setup();
    const { container } = render(<SearchHarness />);

    const searchInput = screen.getByLabelText('Buscar lançamentos');
    expect(searchInput).toHaveValue('Supermercado');

    const clearBtn = screen.getByRole('button', { name: 'Limpar busca' });
    await user.click(clearBtn);

    expect(searchInput).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Limpar busca' })).not.toBeInTheDocument();

    await expectNoA11yViolations(container);
  });
});

describe('ListRow (DS-COMP-004)', () => {
  it('renderiza estados atrasada, pendente e reservada com borda lateral 3px, badge e valor sem truncamento', async () => {
    const user = userEvent.setup();
    const onSelectRow = vi.fn();
    const onCheck = vi.fn();

    const { container } = render(
      <div>
        <ListRow
          status="overdue"
          icon={<ArrowUpRightIcon size={18} />}
          iconTone="danger"
          title="Aluguel Apartamento"
          metadata="25/Out · Itaú Conta · Moradia"
          value="R$ 1.850,00"
          badge={<Badge variant="danger">Atrasada</Badge>}
          leadingSlot={
            <Checkbox
              label="Selecionar Aluguel Apartamento"
              checked={false}
              onCheckedChange={onCheck}
            />
          }
          onClick={onSelectRow}
          actionLabel="Abrir ações de Aluguel Apartamento"
        />

        <ListRow
          status="pending"
          icon={<ArrowUpRightIcon size={18} />}
          iconTone="warning"
          title="Energia Elétrica"
          metadata="28/Out · Itaú Conta · Contas"
          value="R$ 245,90"
          badge={<Badge variant="warning">Pendente</Badge>}
        />

        <ListRow
          status="reserved"
          icon={<ArrowDownLeftIcon size={18} />}
          iconTone="info"
          title="IPVA Parcela 3"
          metadata="30/Out · Caixinha de Contas"
          value="R$ 620,00"
          valueTone="info"
          badge={<Badge variant="info">Reservada</Badge>}
        />
      </div>,
    );

    const overdueRow = screen.getByText('Aluguel Apartamento').closest('[data-status]');
    const pendingRow = screen.getByText('Energia Elétrica').closest('[data-status]');
    const reservedRow = screen.getByText('IPVA Parcela 3').closest('[data-status]');

    expect(overdueRow).toHaveClass('border-l-[3px]', 'border-l-semantic-danger', 'bg-row-overdue');
    expect(pendingRow).toHaveClass('border-l-[3px]', 'border-l-semantic-warning', 'bg-row-pending');
    expect(reservedRow).toHaveClass('border-l-[3px]', 'border-l-semantic-info', 'bg-row-reserved');

    const moneyValue = screen.getByText('R$ 1.850,00');
    expect(moneyValue).toHaveClass('money-value');
    expect(moneyValue).not.toHaveClass('truncate');

    const rowButton = screen.getByRole('button', {
      name: /Abrir ações de Aluguel Apartamento.*Aluguel Apartamento/i,
    });
    expect(rowButton).not.toHaveAttribute('aria-label');
    expect(rowButton).toHaveAccessibleName(/R\$ 1\.850,00/);

    await user.click(rowButton);
    expect(onSelectRow).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Aluguel Apartamento' }));
    expect(onCheck).toHaveBeenCalledWith(true);

    await expectNoA11yViolations(container);
  });
});
