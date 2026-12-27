import { useEffect, useId, useRef, useState } from 'react';
import type { FreeToSpendDto } from '@domain/contracts/dashboard';
import { cn, formatCentsToBRL } from '@web/components/ui';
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

const DEFAULT_SVG_WIDTH = 320;
const SVG_HEIGHT = 74;

export function LiquidityCurveChart({ freeToSpend }: LiquidityCurveChartProps) {
  const gradientId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [measuredWidth, setMeasuredWidth] = useState(DEFAULT_SVG_WIDTH);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) {
      return;
    }

    const updateWidth = () => {
      const next = Math.round(node.getBoundingClientRect().width);
      if (next > 0) {
        setMeasuredWidth(next);
      }
    };

    updateWidth();

    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver(() => {
      updateWidth();
    });
    observer.observe(node);

    return () => {
      observer.disconnect();
    };
  }, []);

  const isDeficit = freeToSpend.deficitCents > 0;
  const rawPoints = freeToSpend.curve60d;

  const width = measuredWidth;
  const height = SVG_HEIGHT;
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

  const leftPct = minPoint
    ? Math.min(98, Math.max(2, (minPoint.x / width) * 100))
    : 50;
  const topPct = minPoint
    ? Math.min(92, Math.max(8, (minPoint.y / height) * 100))
    : 50;
  const alignRight = leftPct > 58;
  const placeBelow = topPct < 36;

  return (
    <div ref={containerRef} className="relative h-[74px] w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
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
          <circle
            cx={minPoint.x}
            cy={minPoint.y}
            r={4.5}
            fill="var(--color-surface-card)"
            stroke={strokeColor}
            strokeWidth={2.4}
          />
        ) : null}
      </svg>

      {/* Rótulo do vale mínimo em overlay HTML para tipografia nítida 1:1 em qualquer largura */}
      {minPoint && markerLabel ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
        >
          <span
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
            }}
            className={cn(
              'absolute whitespace-nowrap text-xs tabular-nums leading-none',
              isDeficit
                ? 'font-bold text-semantic-danger'
                : 'font-semibold text-text-secondary',
              alignRight ? '-translate-x-[calc(100%+8px)]' : 'translate-x-2.5',
              placeBelow ? 'translate-y-2' : '-translate-y-[calc(100%+4px)]',
            )}
          >
            {markerLabel}
          </span>
        </div>
      ) : null}
    </div>
  );
}
