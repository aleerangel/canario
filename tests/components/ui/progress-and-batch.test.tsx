import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AlertCircleIcon,
  BankIcon,
  BatchActionBar,
  CalendarIcon,
  EditIcon,
  FilePdfIcon,
  FilterIcon,
  ProgressBar,
  ProgressRing,
  RefundIcon,
  SearchIcon,
  TargetIcon,
  TransferIcon,
  TrashIcon,
  TrendingUpIcon,
  VaultIcon,
} from '@web/components/ui';
import { expectNoA11yViolations } from './a11y';

afterEach(() => {
  cleanup();
});

describe('ProgressBar e ProgressRing (DS-COMP-005 / DS-TOK-005)', () => {
  it('aplica estritamente DS-TOK-005 em tetos de despesas (0-79% neutro, 80-99% % warning, >=100% danger travado em 100%)', async () => {
    const { container } = render(
      <div className="space-y-4">
        <ProgressBar
          variant="expense-cap"
          value={55}
          label="Teto Alimentação"
          showPercentage
        />
        <ProgressBar
          variant="expense-cap"
          value={88}
          label="Teto Transporte"
          showPercentage
        />
        <ProgressBar
          variant="expense-cap"
          value={124}
          label="Teto Lazer"
          showPercentage
        />
        <ProgressBar
          variant="goal"
          value={72}
          label="Meta de Aporte"
          showPercentage
        />
      </div>,
    );

    const bars = screen.getAllByRole('progressbar');
    expect(bars).toHaveLength(4);

    // 0-79%: barra neutra + percentual secondary
    const lowFill = bars[0]?.querySelector('[data-slot="progress-fill"]');
    expect(lowFill).toHaveClass('bg-semantic-neutral-bar');
    expect(lowFill).not.toHaveClass('bg-accent-interactive', 'bg-accent-solid');
    expect(screen.getByText('55%')).toHaveClass('text-text-secondary', 'tabular-nums');

    // 80-99%: barra permanece neutra e apenas percentual acende em warning
    const warnFill = bars[1]?.querySelector('[data-slot="progress-fill"]');
    expect(warnFill).toHaveClass('bg-semantic-neutral-bar');
    expect(screen.getByText('88%')).toHaveClass('text-semantic-warning', 'tabular-nums');

    // >= 100%: barra travada em 100% visual e percentual em danger
    const overFill = bars[2]?.querySelector('[data-slot="progress-fill"]') as HTMLElement | null;
    expect(overFill).toHaveClass('bg-semantic-danger');
    expect(overFill?.style.width).toBe('100%');
    expect(screen.getByText('124%')).toHaveClass('text-semantic-danger', 'tabular-nums');

    // Meta: semantic.positive
    const goalFill = bars[3]?.querySelector('[data-slot="progress-fill"]');
    expect(goalFill).toHaveClass('bg-semantic-positive');
    expect(screen.getByText('72%')).toHaveClass('text-semantic-positive');

    await expectNoA11yViolations(container);
  });

  it('renderiza ProgressRing vetorial SVG em semantic.positive com fonte >= 12px e tabular-nums', async () => {
    const { container } = render(
      <ProgressRing value={65} label="Progresso da Caixinha Viagem" />,
    );

    const ring = screen.getByRole('progressbar', { name: 'Progresso da Caixinha Viagem' });
    expect(ring).toHaveAttribute('aria-valuenow', '65');

    const arc = ring.querySelector('[data-slot="progress-ring-arc"]');
    expect(arc).toHaveClass('text-semantic-positive');

    const pct = screen.getByText('65%');
    expect(pct).toHaveClass('text-xs', 'tabular-nums', 'text-semantic-positive');

    await expectNoA11yViolations(container);
  });
});

describe('BatchActionBar (DS-COMP-003)', () => {
  it('fica oculta quando selectedCount é 0 e exibe contagem, soma em tabular-nums e ações quando >= 1', async () => {
    const user = userEvent.setup();
    const onReserve = vi.fn();
    const onPay = vi.fn();

    const { rerender, container } = render(
      <BatchActionBar
        selectedCount={0}
        totalCents={0}
        onReserve={onReserve}
        onPay={onPay}
      />,
    );

    expect(screen.queryByRole('region', { name: 'Ações em lote' })).not.toBeInTheDocument();

    rerender(
      <BatchActionBar
        selectedCount={3}
        totalCents={271590}
        onReserve={onReserve}
        onPay={onPay}
      />,
    );

    const region = screen.getByRole('region', { name: 'Ações em lote' });
    expect(region).toBeInTheDocument();
    expect(region).toHaveClass(
      'safe-area-bottom',
      'bottom-[calc(4.5rem+var(--safe-area-bottom))]',
      'lg:bottom-6',
    );
    expect(screen.getByText('3 selecionadas')).toBeInTheDocument();

    const totalEl = screen.getByText('R$ 2.715,90');
    expect(totalEl).toHaveClass('money-value');

    await user.click(screen.getByRole('button', { name: 'Reservar' }));
    await user.click(screen.getByRole('button', { name: 'Quitar lote' }));
    expect(onReserve).toHaveBeenCalledTimes(1);
    expect(onPay).toHaveBeenCalledTimes(1);

    await expectNoA11yViolations(container);
  });
});

describe('Ícones SVG adicionais (DS-TOK-006)', () => {
  it('renderizam traço uniforme 1.8px e respeitam acessibilidade sem emojis', async () => {
    const { container } = render(
      <div>
        <SearchIcon />
        <FilterIcon />
        <FilePdfIcon />
        <TransferIcon />
        <RefundIcon />
        <BankIcon />
        <VaultIcon />
        <TargetIcon />
        <TrendingUpIcon />
        <CalendarIcon />
        <EditIcon />
        <TrashIcon />
        <AlertCircleIcon aria-label="Alerta de erro" />
      </div>,
    );

    const svgs = container.querySelectorAll('svg');
    expect(svgs).toHaveLength(13);
    for (const svg of svgs) {
      expect(svg).toHaveAttribute('stroke-width', '1.8');
    }

    expect(screen.getByRole('img', { name: 'Alerta de erro' })).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
