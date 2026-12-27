import type { FreeToSpendDto } from '@domain/contracts/dashboard';
import {
  Badge,
  CardDivider,
  Sheet,
  SheetContent,
  formatCentsToBRL,
} from '@web/components/ui';
import { formatIsoDateShort } from '@web/lib/format';

export interface LiquidityDetailSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  freeToSpend: FreeToSpendDto;
}

export function LiquidityDetailSheet({
  open,
  onOpenChange,
  freeToSpend,
}: LiquidityDetailSheetProps) {
  const isDeficit = freeToSpend.deficitCents > 0;

  // Extrai marcos onde o saldo projetado muda + ponto inicial, gargalo e ponto final
  const milestones: Array<{
    date: string;
    balanceCents: number;
    deltaCents: number;
    isBottleneck: boolean;
  }> = [];

  const curve = freeToSpend.curve60d;
  for (let i = 0; i < curve.length; i += 1) {
    const point = curve[i];
    if (!point) continue;
    const prev = i > 0 ? curve[i - 1] : null;
    const deltaCents = prev ? point.balanceCents - prev.balanceCents : 0;
    const isBottleneck = Boolean(
      freeToSpend.bottleneckDate && point.date === freeToSpend.bottleneckDate,
    );

    if (i === 0 || i === curve.length - 1 || deltaCents !== 0 || isBottleneck) {
      milestones.push({
        date: point.date,
        balanceCents: point.balanceCents,
        deltaCents,
        isBottleneck,
      });
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Projeção sequencial · 60 dias">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 rounded-control bg-surface-subtle border border-border-hairline p-3.5">
            <div>
              <span className="block text-xs text-text-secondary">Operacional</span>
              <strong className="money-value block text-base font-bold text-text-primary mt-0.5">
                {formatCentsToBRL(freeToSpend.operationalTotalCents)}
              </strong>
            </div>
            <div>
              <span className="block text-xs text-text-secondary">A vencer (descoberto)</span>
              <strong className="money-value block text-base font-bold text-text-primary mt-0.5">
                {formatCentsToBRL(freeToSpend.upcomingUncoveredCents)}
              </strong>
            </div>
            <div className="col-span-2 pt-2.5 border-t border-border-hairline flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-text-secondary">
                {isDeficit ? 'Déficit no vale mínimo' : 'Livre para gastar'}
              </span>
              <strong
                className={
                  isDeficit
                    ? 'money-value text-base font-extrabold text-semantic-danger'
                    : 'money-value text-base font-extrabold text-semantic-positive'
                }
              >
                {isDeficit
                  ? `-${formatCentsToBRL(freeToSpend.deficitCents)}`
                  : formatCentsToBRL(freeToSpend.freeCents)}
              </strong>
            </div>
          </div>

          <CardDivider />

          {milestones.length === 0 ? (
            <p className="text-xs text-text-muted text-center py-4">
              Nenhum evento projetado nos próximos 60 dias.
            </p>
          ) : (
            <ul className="divide-y divide-border-hairline rounded-control border border-border-hairline bg-surface-card overflow-hidden">
              {milestones.map((item, idx) => (
                <li
                  key={`${item.date}-${idx}`}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs tabular-nums"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-text-primary">
                      {formatIsoDateShort(item.date)}
                    </span>
                    {item.isBottleneck ? (
                      <Badge variant={isDeficit ? 'danger' : 'warning'}>
                        {isDeficit ? 'Gargalo' : 'Vale mínimo'}
                      </Badge>
                    ) : idx === 0 ? (
                      <Badge variant="neutral">Hoje</Badge>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {item.deltaCents !== 0 ? (
                      <span
                        className={
                          item.deltaCents > 0
                            ? 'money-value font-semibold text-semantic-positive'
                            : 'money-value font-medium text-text-secondary'
                        }
                      >
                        {item.deltaCents > 0 ? '+' : ''}
                        {formatCentsToBRL(item.deltaCents)}
                      </span>
                    ) : null}
                    <strong
                      className={
                        item.balanceCents < 0
                          ? 'money-value font-bold text-semantic-danger'
                          : 'money-value font-bold text-text-primary'
                      }
                    >
                      {formatCentsToBRL(item.balanceCents)}
                    </strong>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
