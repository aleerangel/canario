import { useEffect, useState } from 'react';
import type { DashboardEvolutionPointDto } from '@domain/contracts/dashboard';
import { formatCentsToBRL } from '@web/components/ui';
import { formatMonthAbbrev, formatYearMonthShort } from '@web/lib/format';

export interface DashboardEvolutionChartProps {
  points: readonly DashboardEvolutionPointDto[];
}

export default function DashboardEvolutionChart({
  points,
}: DashboardEvolutionChartProps) {
  const [selectedIndex, setSelectedIndex] = useState(() =>
    Math.max(0, points.length - 1),
  );

  useEffect(() => {
    setSelectedIndex(Math.max(0, points.length - 1));
  }, [points.length]);

  if (points.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-text-muted">
        Nenhuma movimentação registrada neste período.
      </p>
    );
  }

  const safeIndex = Math.min(selectedIndex, points.length - 1);
  const selected = points[safeIndex];

  const maxCents = Math.max(
    ...points.map((point) =>
      Math.max(0, point.incomeCents, Math.abs(point.expenseCents)),
    ),
    1,
  );

  const svgWidth = 360;
  const svgHeight = 96;
  const topPad = 8;
  const barAreaHeight = 80;
  const slotWidth = svgWidth / points.length;
  const barWidth = Math.min(12, Math.max(5, slotWidth * 0.24));
  const barGap = Math.max(2, Math.min(4, slotWidth * 0.08));

  return (
    <div>
      <div className="w-full overflow-hidden">
        <svg
          role="img"
          aria-label="Gráfico de evolução mensal de entradas, despesas e balanço"
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-[104px] block"
        >
          {points.map((point, index) => {
            const incVal = Math.max(0, point.incomeCents);
            const expVal = Math.max(0, point.expenseCents);
            const incHeight =
              incVal > 0 ? Math.max(6, Math.round((incVal / maxCents) * barAreaHeight)) : 2;
            const expHeight =
              expVal > 0 ? Math.max(6, Math.round((expVal / maxCents) * barAreaHeight)) : 2;

            const centerX = index * slotWidth + slotWidth / 2;
            const incX = centerX - barGap / 2 - barWidth;
            const expX = centerX + barGap / 2;
            const incY = topPad + (barAreaHeight - incHeight);
            const expY = topPad + (barAreaHeight - expHeight);
            const isSelected = index === safeIndex;
            const isExpenseOver = expVal > incVal && expVal > 0;

            return (
              <g
                key={point.month}
                onClick={() => setSelectedIndex(index)}
                className="cursor-pointer"
              >
                {isSelected ? (
                  <rect
                    x={index * slotWidth + 2}
                    y={2}
                    width={Math.max(4, slotWidth - 4)}
                    height={svgHeight - 4}
                    rx={8}
                    className="fill-row-hover"
                  />
                ) : null}

                <rect
                  x={incX}
                  y={incY}
                  width={barWidth}
                  height={incHeight}
                  rx={3}
                  className="fill-semantic-positive transition-opacity"
                  opacity={isSelected ? 1 : 0.8}
                />

                <rect
                  x={expX}
                  y={expY}
                  width={barWidth}
                  height={expHeight}
                  rx={3}
                  className={
                    isExpenseOver
                      ? 'fill-semantic-danger transition-opacity'
                      : 'fill-semantic-neutral-bar transition-opacity'
                  }
                  opacity={isSelected ? 1 : 0.8}
                />
              </g>
            );
          })}
        </svg>
      </div>

      <div
        className="grid gap-1 mt-1"
        style={{
          gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))`,
        }}
      >
        {points.map((point, index) => {
          const isSelected = index === safeIndex;
          const shortMonth = formatMonthAbbrev(point.month);
          return (
            <button
              key={point.month}
              type="button"
              aria-pressed={isSelected}
              aria-label={`${shortMonth} (${formatYearMonthShort(point.month)}): Entradas ${formatCentsToBRL(point.incomeCents)}, Despesas ${formatCentsToBRL(point.expenseCents)}, Balanço ${formatCentsToBRL(point.balanceCents)}`}
              onClick={() => setSelectedIndex(index)}
              className={
                isSelected
                  ? 'min-h-11 lg:min-h-9 text-xs font-bold text-text-primary text-center cursor-pointer tabular-nums rounded-btn-row bg-surface-subtle/60'
                  : 'min-h-11 lg:min-h-9 text-xs font-semibold text-text-muted hover:text-text-secondary text-center cursor-pointer tabular-nums rounded-btn-row'
              }
            >
              {shortMonth}
            </button>
          );
        })}
      </div>

      {selected ? (
        <div
          aria-live="polite"
          className="mt-3 rounded-control bg-surface-subtle border border-border-hairline px-3 py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs tabular-nums"
        >
          <strong className="font-bold text-text-primary">
            {formatYearMonthShort(selected.month)}
          </strong>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-semantic-positive font-semibold">
              Entradas{' '}
              <span className="money-value">{formatCentsToBRL(selected.incomeCents)}</span>
            </span>
            <span className="text-text-secondary font-medium">
              Despesas{' '}
              <span className="money-value">{formatCentsToBRL(selected.expenseCents)}</span>
            </span>
            <span
              className={
                selected.balanceCents < 0
                  ? 'text-semantic-danger font-bold'
                  : 'text-text-primary font-bold'
              }
            >
              Balanço{' '}
              <span className="money-value">{formatCentsToBRL(selected.balanceCents)}</span>
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
