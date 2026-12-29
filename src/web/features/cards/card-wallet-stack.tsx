import { useMemo, useState, type CSSProperties } from 'react';
import type { InvoiceStatus } from '@domain/cards';
import type { CoverageStatus } from '@domain/ledger';
import { Badge, cn, formatCentsToBRL } from '@web/components/ui';
import { formatIsoDateShort, getPartialReservationMetrics } from '@web/lib/format';

export interface CardWalletStackItem {
  cardId: string;
  name: string;
  currentInvoiceCents: number;
  closingDate: string;
  dueDate: string;
  usedLimitCents: number;
  availableLimitCents: number;
  limitCents: number;
  invoiceStatus: InvoiceStatus;
  reservedCents?: number;
  uncoveredCents?: number;
  coverageStatus?: CoverageStatus;
}

export interface CardWalletStackProps {
  cards: readonly CardWalletStackItem[];
  activeCardId?: string | null;
  onSelectCard?: (cardId: string) => void;
  ariaLabel?: string;
  className?: string;
}

const INVOICE_STATUS_META: Record<
  InvoiceStatus,
  { label: string; variant: 'neutral' | 'warning' | 'info' | 'positive' }
> = {
  open: { label: 'Aberta', variant: 'neutral' },
  closed: { label: 'Fechada', variant: 'warning' },
  partially_paid: { label: 'Parcial', variant: 'info' },
  paid: { label: 'Paga', variant: 'positive' },
};

const CARD_SURFACE_GRADIENTS: readonly string[] = [
  'linear-gradient(135deg, color-mix(in srgb, var(--color-accent-interactive) 18%, var(--color-surface-card)) 0%, var(--color-surface-canvas) 100%)',
  'linear-gradient(135deg, var(--color-surface-elevated) 0%, var(--color-surface-card) 100%)',
  'linear-gradient(135deg, color-mix(in srgb, var(--color-semantic-warning) 14%, var(--color-surface-card)) 0%, var(--color-surface-canvas) 100%)',
  'linear-gradient(135deg, color-mix(in srgb, var(--color-semantic-info) 16%, var(--color-surface-card)) 0%, var(--color-surface-canvas) 100%)',
];

function resolveCardGradient(cardId: string, fallbackIndex: number): CSSProperties {
  let hash = 0;
  for (let i = 0; i < cardId.length; i += 1) {
    hash = (hash * 31 + cardId.charCodeAt(i)) >>> 0;
  }
  const idx = (hash + fallbackIndex) % CARD_SURFACE_GRADIENTS.length;
  return {
    background: CARD_SURFACE_GRADIENTS[idx] ?? CARD_SURFACE_GRADIENTS[0],
  };
}

export function CardWalletStack({
  cards,
  activeCardId,
  onSelectCard,
  ariaLabel = 'Wallet de cartões de crédito',
  className,
}: CardWalletStackProps) {
  const [internalActiveId, setInternalActiveId] = useState<string | null>(
    () => cards[0]?.cardId ?? null,
  );

  const resolvedActiveId = useMemo(() => {
    const candidate = activeCardId ?? internalActiveId;
    if (candidate && cards.some((card) => card.cardId === candidate)) {
      return candidate;
    }
    return cards[0]?.cardId ?? null;
  }, [activeCardId, internalActiveId, cards]);

  // Cartões recolhidos acima; cartão em destaque (próximo vencimento / selecionado) na posição mais inferior
  const orderedCards = useMemo(() => {
    if (cards.length <= 1 || !resolvedActiveId) {
      return [...cards];
    }
    const collapsed = cards.filter((card) => card.cardId !== resolvedActiveId);
    const active = cards.find((card) => card.cardId === resolvedActiveId);
    return active ? [...collapsed, active] : [...cards];
  }, [cards, resolvedActiveId]);

  if (cards.length === 0) {
    return null;
  }

  function handleSelect(cardId: string) {
    if (activeCardId === undefined) {
      setInternalActiveId(cardId);
    }
    onSelectCard?.(cardId);
  }

  return (
    <div
      role="region"
      aria-label={ariaLabel}
      className={cn('flex flex-col min-w-0', className)}
    >
      {orderedCards.map((card, visualIndex) => {
        const isActive = card.cardId === resolvedActiveId;
        const statusMeta = INVOICE_STATUS_META[card.invoiceStatus];
        const usedRatio =
          card.limitCents > 0
            ? Math.min(100, Math.max(0, Math.round((card.usedLimitCents / card.limitCents) * 100)))
            : 0;
        const isOverLimit = card.limitCents > 0 && card.usedLimitCents >= card.limitCents;
        const originalIndex = cards.findIndex((item) => item.cardId === card.cardId);
        const partialMetrics =
          card.coverageStatus === 'partially_reserved'
            ? getPartialReservationMetrics({
                totalCents: card.currentInvoiceCents,
                reservedCents: card.reservedCents ?? 0,
                uncoveredCents: card.uncoveredCents,
                coverageStatus: card.coverageStatus,
              })
            : null;

        return (
          <button
            key={card.cardId}
            type="button"
            data-card-id={card.cardId}
            data-active={isActive ? 'true' : 'false'}
            aria-expanded={isActive}
            onClick={() => handleSelect(card.cardId)}
            style={resolveCardGradient(card.cardId, Math.max(0, originalIndex))}
            className={cn(
              'pressable relative w-full text-left rounded-wallet border border-border-strong cursor-pointer',
              'shadow-[0_-6px_20px_rgba(0,0,0,0.45),var(--shadow-specular)]',
              'transition-[transform,opacity] duration-[170ms] ease-[var(--ease-canario)]',
              visualIndex > 0 && '-mt-3',
              isActive
                ? 'z-20 px-4 py-4 opacity-100'
                : 'z-10 px-4 pt-3.5 pb-6 opacity-90 hover:opacity-100 min-h-14',
            )}
          >
            <div className="flex items-start justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <span className="inline-flex flex-wrap items-center gap-1.5 text-sm font-bold text-text-primary leading-snug break-words">
                  <span>{card.name}</span>
                  {isActive && card.coverageStatus === 'reserved' ? (
                    <Badge variant="info">Reservada</Badge>
                  ) : isActive && partialMetrics ? (
                    <Badge variant="warning">{partialMetrics.percent}% reservada</Badge>
                  ) : null}
                </span>
                <span className="block text-xs text-text-secondary tabular-nums mt-0.5">
                  Vence {formatIsoDateShort(card.dueDate)}
                  {isActive ? ` · Fecha ${formatIsoDateShort(card.closingDate)}` : ''}
                </span>
              </div>

              <span className="money-value text-base font-extrabold text-text-primary shrink-0">
                {formatCentsToBRL(card.currentInvoiceCents)}
              </span>
            </div>

            {isActive ? (
              <div className="mt-3.5 pt-3 border-t border-border-hairline space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                  </div>
                  <span className="text-xs text-text-secondary tabular-nums">
                    Usado {usedRatio}%
                  </span>
                </div>

                <div
                  aria-hidden="true"
                  className="h-1.5 w-full rounded-pill bg-border-hairline overflow-hidden"
                >
                  <div
                    style={{ width: `${usedRatio}%` }}
                    className={cn(
                      'h-full rounded-pill transition-[width] duration-200',
                      isOverLimit ? 'bg-semantic-danger' : 'bg-text-primary',
                    )}
                  />
                </div>

                {partialMetrics ? (
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-text-secondary tabular-nums">
                    <span>
                      Reservado{' '}
                      <strong className="money-value font-semibold text-text-primary">
                        {formatCentsToBRL(partialMetrics.reservedCents)}
                      </strong>
                    </span>
                    <span>
                      Falta reservar{' '}
                      <strong className="money-value font-semibold text-semantic-warning">
                        {formatCentsToBRL(partialMetrics.uncoveredCents)}
                      </strong>
                    </span>
                  </div>
                ) : null}

                <div className="flex items-center justify-between gap-2 text-xs text-text-secondary tabular-nums">
                  <span>Limite disponível</span>
                  <strong
                    className={cn(
                      'money-value font-bold',
                      card.availableLimitCents < 0
                        ? 'text-semantic-danger'
                        : 'text-text-primary',
                    )}
                  >
                    {formatCentsToBRL(card.availableLimitCents)}
                  </strong>
                </div>
              </div>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
