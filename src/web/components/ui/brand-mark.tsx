import { useId, type SVGProps } from 'react';
import { cn } from './cn';

export const BRAND_MARK_BODY_PATH =
  'M 124 338 C 156 266, 202 214, 266 184 C 286 154, 316 142, 344 150 C 358 154, 368 164, 374 174 L 402 180 L 378 198 C 374 268, 326 336, 244 358 C 198 370, 152 362, 124 338 Z';

export const BRAND_MARK_WING_PATH =
  'M 192 316 C 220 264, 262 232, 318 220 C 302 272, 260 310, 192 316 Z';

export type BrandMarkCrop = 'default' | 'fab';

const BRAND_MARK_VIEWBOX: Record<BrandMarkCrop, string> = {
  default: '0 0 512 512',
  fab: '72 96 368 340',
};

export interface BrandMarkProps extends SVGProps<SVGSVGElement> {
  size?: number;
  crop?: BrandMarkCrop;
}

export function BrandMark({
  size,
  crop = 'default',
  className,
  'aria-label': ariaLabel,
  'aria-hidden': ariaHidden,
  ...props
}: BrandMarkProps) {
  const uid = useId();
  const glowEmeraldId = `${uid}-glow-emerald`;
  const glowCobaltId = `${uid}-glow-cobalt`;
  const bodyGradientId = `${uid}-body`;
  const wingGradientId = `${uid}-wing`;

  return (
    <svg
      width={size}
      height={size}
      viewBox={BRAND_MARK_VIEWBOX[crop]}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden={ariaLabel ? undefined : (ariaHidden ?? true)}
      aria-label={ariaLabel}
      role={ariaLabel ? 'img' : undefined}
      className={cn('shrink-0 overflow-hidden', className)}
      {...props}
    >
      <defs>
        <radialGradient id={glowEmeraldId} cx="20%" cy="15%" r="65%">
          <stop
            offset="0%"
            stopColor="var(--color-semantic-positive)"
            stopOpacity="0.2"
          />
          <stop
            offset="100%"
            stopColor="var(--color-semantic-positive)"
            stopOpacity="0"
          />
        </radialGradient>
        <radialGradient id={glowCobaltId} cx="85%" cy="88%" r="60%">
          <stop
            offset="0%"
            stopColor="var(--color-accent-interactive)"
            stopOpacity="0.16"
          />
          <stop
            offset="100%"
            stopColor="var(--color-accent-interactive)"
            stopOpacity="0"
          />
        </radialGradient>
        <linearGradient id={bodyGradientId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--color-accent-interactive)" />
          <stop offset="100%" stopColor="var(--color-semantic-positive)" />
        </linearGradient>
        <linearGradient id={wingGradientId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop
            offset="0%"
            stopColor="var(--color-text-primary)"
            stopOpacity="0.3"
          />
          <stop
            offset="100%"
            stopColor="var(--color-semantic-positive)"
            stopOpacity="0.05"
          />
        </linearGradient>
      </defs>

      <rect width="512" height="512" fill="var(--color-surface-canvas)" />
      <rect width="512" height="512" fill={`url(#${glowEmeraldId})`} />
      <rect width="512" height="512" fill={`url(#${glowCobaltId})`} />

      <path d={BRAND_MARK_BODY_PATH} fill={`url(#${bodyGradientId})`} />
      <path d={BRAND_MARK_WING_PATH} fill={`url(#${wingGradientId})`} />
      <circle cx="342" cy="180" r="10" fill="var(--color-surface-canvas)" />
    </svg>
  );
}
