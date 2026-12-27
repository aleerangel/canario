import { useId } from 'react';
import type { FreeToSpendDto } from '@domain/contracts/dashboard';
import { formatCentsToBRL } from '@web/components/ui';
import { formatIsoDateShort } from '@web/lib/format';

export interface LiquidityCurveChartProps {
  freeToSpend: FreeToSpendDto;
}

interface PlottedPoint {
  x: number;
  y: number;
  date: string;
  balanceCents: number;
}

export function LiquidityCurveChart({ freeToSpend }: LiquidityCurveChartProps) {
  const gradientId = useId();
  const isDeficit = freeToSpend.deficitCents > 0;
  const rawPoints = freeToSpend.curve60d;

  const width = 320;
  const height = 74;
  const padTop = 10;
  const padBottom = 14;
  const usableHeight = height - padTop - padBottom;

  const series =
    rawPoints.length >= 2
      ? rawPoints
      : rawPoints.length === 1 && rawPoints[0]
        ? [rawPoints[0], rawPoints[0]]
        : [
            { date: '', balanceCents: freeToSpend.operationalTotalCents },
            { date: '', balanceCents: freeToSpend.freeCents },
          ];

  const balances = series.map((point) => point.balanceCents);
  const minVal = Math.min(...balances, 0);
  const maxVal = Math.max(...balances, 1);
  const range = Math.max(1, maxVal - minVal);

  const mapY = (cents: number): number => {
    const normalized = (cents - minVal) / range;
    return Number((padTop + (1 - normalized) * usableHeight).toFixed(2));
  };

  const plotted: PlottedPoint[] = series.map((point, index) => {
    const x = Number(((index / Math.max(1, series.length - 1)) * width).toFixed(2));
    return {
      x,
      y: mapY(point.balanceCents),
      date: point.date,
      balanceCents: point.balanceCents,
    };
  });

  // Encontra o ponto de vale mínimo (prioriza bottleneckDate quando presente)
  let minIndex = 0;
  if (freeToSpend.bottleneckDate) {
    const exactIdx = plotted.findIndex((p) => p.date === freeToSpend.bottleneckDate);
    if (exactIdx >= 0) {
      minIndex = exactIdx;
    } else {
      for (let i = 1; i < plotted.length; i += 1) {
        if ((plotted[i]?.balanceCents ?? 0) < (plotted[minIndex]?.balanceCents ?? 0)) {
          minIndex = i;
        }
      }
    }
  } else {
    for (let i = 1; i < plotted.length; i += 1) {
      if ((plotted[i]?.balanceCents ?? 0) < (plotted[minIndex]?.balanceCents ?? 0)) {
        minIndex = i;
      }
    }
  }

  const minPoint = plotted[minIndex] ?? plotted[0];
  const linePath = plotted
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x},${point.y}`)
    .join(' ');
  const areaPath = `${linePath} L${width},${height} L0,${height} Z`;

  const zeroY = mapY(0);
  const strokeColor = isDeficit
    ? 'var(--color-semantic-danger)'
    : 'var(--color-semantic-positive)';
  const zeroStrokeColor = isDeficit
    ? 'var(--color-semantic-danger-border)'
    : 'var(--color-border-strong)';

  const valleyDateLabel =
    freeToSpend.bottleneckDate
      ? formatIsoDateShort(freeToSpend.bottleneckDate)
      : minPoint?.date
        ? formatIsoDateShort(minPoint.date)
        : '';

  const markerLabel = isDeficit
    ? `-${formatCentsToBRL(freeToSpend.deficitCents)}${valleyDateLabel ? ` · ${valleyDateLabel}` : ''}`
    : valleyDateLabel
      ? `Vale ${valleyDateLabel}`
      : '';

  const alignRight = (minPoint?.x ?? 0) > width * 0.58;
  const labelX = minPoint
    ? alignRight
      ? Math.max(8, minPoint.x - 10)
      : Math.min(width - 8, minPoint.x + 10)
    : 12;
  const labelY = minPoint
    ? minPoint.y < 24
      ? minPoint.y + 16
      : minPoint.y - 8
    : 20;

  return (
    <div className="relative h-[74px] w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        className="w-full h-full overflow-visible block"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity={isDeficit ? 0.3 : 0.26} />
            <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
          </linearGradient>
        </defs>

        <line
          x1={0}
          y1={zeroY}
          x2={width}
          y2={zeroY}
          stroke={zeroStrokeColor}
          strokeDasharray="4 4"
          strokeWidth={1}
        />

        <path d={areaPath} fill={`url(#${gradientId})`} />

        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {minPoint ? (
          <>
            <circle
              cx={minPoint.x}
              cy={minPoint.y}
              r={4.5}
              fill="var(--color-surface-card)"
              stroke={strokeColor}
              strokeWidth={2.4}
            />
            {markerLabel ? (
              <text
                x={labelX}
                y={labelY}
                textAnchor={alignRight ? 'end' : 'start'}
                fill={
                  isDeficit
                    ? 'var(--color-semantic-danger)'
                    : 'var(--color-text-secondary)'
                }
                fontSize={12}
                fontWeight={isDeficit ? 700 : 600}
                className="tabular-nums"
              >
                {markerLabel}
              </text>
            ) : null}
          </>
        ) : null}
      </svg>
    </div>
  );
}
