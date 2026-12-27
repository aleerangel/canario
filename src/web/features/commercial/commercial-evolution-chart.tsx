import { useEffect, useState } from 'react';
import type { CommercialEvolutionPointDto } from '@domain/contracts/commercial';
import { formatCentsToBRL } from '@web/components/ui';
import { formatMonthAbbrev, formatYearMonthShort } from '@web/lib/format';

export interface CommercialEvolutionChartProps {
  points: readonly CommercialEvolutionPointDto[];
}

export default function CommercialEvolutionChart({
  points,
}: CommercialEvolutionChartProps) {
  const [selectedIndex, setSelectedIndex] = useState(() =>
    Math.max(0, points.length - 1),
  );

  useEffect(() => {
    setSelectedIndex(Math.max(0, points.length - 1));
  }, [points.length]);

  if (points.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-text-muted">
        Nenhuma movimentação comercial registrada neste período.
      </p>
    );
  }

  const safeIndex = Math.min(selectedIndex, points.length - 1);
  const selected = points[safeIndex];

  const maxCents = Math.max(
    ...points.map((point) =>
      Math.max(0, point.revenueCents, Math.abs(point.expensesCents)),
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
          aria-label="Gráfico de evolução mensal de faturamento recebido, despesas comerciais e lucro líquido"
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-[104px] block"
        >
          {points.map((point, index) => {
            const revVal = Math.max(0, point.revenueCents);
            const expVal = Math.max(0, point.expensesCents);
            const revHeight =
              revVal > 0 ? Math.max(6, Math.round((revVal / maxCents) * barAreaHeight)) : 2;
            const expHeight =
              expVal > 0 ? Math.max(6, Math.round((expVal / maxCents) * barAreaHeight)) : 2;

            const centerX = index * slotWidth + slotWidth / 2;
            const revX = centerX - barGap / 2 - barWidth;
            const expX = centerX + barGap / 2;
            const revY = topPad + (barAreaHeight - revHeight);
            const expY = topPad + (barAreaHeight - expHeight);
            const isSelected = index === safeIndex;
            const isExpenseOver = expVal > revVal && expVal > 0;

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
                  x={revX}
                  y={revY}
                  width={barWidth}
                  height={revHeight}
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
              aria-label={`${shortMonth} (${formatYearMonthShort(point.month)}): Faturamento ${formatCentsToBRL(point.revenueCents)}, Despesas ${formatCentsToBRL(point.expensesCents)}, Lucro ${formatCentsToBRL(point.netProfitCents)}`}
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
              Faturamento{' '}
              <span className="money-value whitespace-nowrap">
                {formatCentsToBRL(selected.revenueCents)}
              </span>
            </span>
            <span className="text-text-secondary font-medium">
              Despesas{' '}
              <span className="money-value whitespace-nowrap">
                {formatCentsToBRL(selected.expensesCents)}
              </span>
            </span>
            <span
              className={
                selected.netProfitCents < 0
                  ? 'text-semantic-danger font-bold'
                  : 'text-text-primary font-bold'
              }
            >
              Lucro{' '}
              <span className="money-value whitespace-nowrap">
                {formatCentsToBRL(selected.netProfitCents)}
              </span>
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
