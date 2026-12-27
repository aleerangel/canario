import { useEffect, useState } from 'react';
import { formatCentsToBRL } from '@web/components/ui';
import { formatMonthAbbrev, formatYearMonthShort } from '@web/lib/format';

export interface PatrimonyEvolutionPoint {
  month: string;
  totalCents: number;
}

export interface PatrimonyEvolutionChartProps {
  points: readonly PatrimonyEvolutionPoint[];
}

export default function PatrimonyEvolutionChart({
  points,
}: PatrimonyEvolutionChartProps) {
  const [selectedIndex, setSelectedIndex] = useState(() =>
    Math.max(0, points.length - 1),
  );

  useEffect(() => {
    setSelectedIndex(Math.max(0, points.length - 1));
  }, [points.length]);

  if (points.length === 0) {
    return null;
  }

  const safeIndex = Math.min(selectedIndex, points.length - 1);
  const selected = points[safeIndex];
  const maxCents = Math.max(...points.map((p) => Math.max(0, p.totalCents)), 1);

  const svgWidth = 360;
  const svgHeight = 84;
  const topPad = 8;
  const barAreaHeight = 62;
  const slotWidth = svgWidth / points.length;
  const barWidth = Math.min(24, Math.max(10, slotWidth * 0.52));

  return (
    <div className="mt-3">
      <div className="w-full overflow-hidden">
        <svg
          role="img"
          aria-label="Gráfico de evolução patrimonial"
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-24 block"
        >
          {points.map((point, index) => {
            const ratio = Math.max(0, point.totalCents) / maxCents;
            const barHeight = Math.max(10, Math.round(ratio * barAreaHeight));
            const x = index * slotWidth + (slotWidth - barWidth) / 2;
            const y = topPad + (barAreaHeight - barHeight);
            const isSelected = index === safeIndex;

            return (
              <g
                key={point.month}
                role="button"
                tabIndex={0}
                aria-label={`${formatYearMonthShort(point.month)}: ${formatCentsToBRL(point.totalCents)}`}
                onClick={() => setSelectedIndex(index)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setSelectedIndex(index);
                  }
                }}
                className="cursor-pointer outline-none"
              >
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barHeight}
                  rx={4}
                  className={
                    isSelected
                      ? 'fill-semantic-positive transition-colors'
                      : 'fill-surface-elevated hover:fill-semantic-positive/75 transition-colors'
                  }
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
          return (
            <button
              key={point.month}
              type="button"
              onClick={() => setSelectedIndex(index)}
              className={
                isSelected
                  ? 'text-xs font-bold text-text-primary text-center cursor-pointer tabular-nums'
                  : 'text-xs font-semibold text-text-muted hover:text-text-secondary text-center cursor-pointer tabular-nums'
              }
            >
              {formatMonthAbbrev(point.month)}
            </button>
          );
        })}
      </div>

      {selected ? (
        <div className="mt-2.5 flex items-center justify-between text-xs text-text-secondary tabular-nums">
          <span>{formatYearMonthShort(selected.month)}</span>
          <strong className="money-value text-text-primary font-bold">
            {formatCentsToBRL(selected.totalCents)}
          </strong>
        </div>
      ) : null}
    </div>
  );
}
