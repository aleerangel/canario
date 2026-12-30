import { useMemo, useState } from 'react';
import type {
  AccountSummaryDto,
  WalletYieldOverviewDto,
} from '@domain/contracts/wallet';
import type { AccountRole } from '@domain/ledger';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDivider,
  ChevronRightIcon,
  ListRow,
  SegmentedControl,
  formatCentsToBRL,
} from '@web/components/ui';
import {
  formatBpsPercent,
  formatCdiPercent,
  formatWalletAccountDisplayName,
  formatYearMonthSlash,
  getCurrentYearMonth,
} from '@web/lib/format';

export interface WalletYieldsCardProps {
  yields: WalletYieldOverviewDto | undefined;
  cdi: {
    annualRateBps: number;
    referenceDate: string;
    isFallback: boolean;
  };
  accounts: AccountSummaryDto[];
  onSelectAccount: (account: AccountSummaryDto) => void;
  onCreateAccount: () => void;
}

type YieldPeriod = 'month' | 'year';

interface UnifiedYieldAccountRow {
  accountId: string;
  displayName: string;
  accountRole: AccountRole;
  isArchived: boolean;
  realizedPeriodCents: number;
  realizedYearCents: number;
  cdiPercentBps: number | null;
  irRateBps: number | null;
  projectedNextMonthYieldCents: number | null;
  projected12MonthsYieldCents: number | null;
  activeAccount: AccountSummaryDto | null;
}

export function WalletYieldsCard({
  yields,
  cdi,
  accounts,
  onSelectAccount,
  onCreateAccount,
}: WalletYieldsCardProps) {
  const [period, setPeriod] = useState<YieldPeriod>('month');

  const safeYields = useMemo<WalletYieldOverviewDto>(() => {
    if (yields) {
      return yields;
    }
    const fallbackMonth = getCurrentYearMonth();
    return {
      referenceMonth: fallbackMonth,
      referenceYear: Number(fallbackMonth.slice(0, 4)),
      realized: {
        monthCents: 0,
        yearCents: 0,
        byAccount: [],
      },
      projected: {
        nextMonthCents: 0,
        next12MonthsCents: 0,
        eligibleAccountsCount: 0,
        eligibleBalanceCents: 0,
        byAccount: [],
      },
    };
  }, [yields]);

  const activeAccountMap = useMemo(() => {
    const map = new Map<string, AccountSummaryDto>();
    for (const acc of accounts) {
      if (acc.archivedAt === null) {
        map.set(acc.id, acc);
      }
    }
    return map;
  }, [accounts]);

  const firstYieldEligiblePocket = useMemo(
    () =>
      accounts.find(
        (acc) =>
          acc.archivedAt === null &&
          (acc.role === 'emergency_reserve' ||
            acc.role === 'goal_pocket' ||
            acc.role === 'bills_pocket'),
      ) ?? null,
    [accounts],
  );

  const periodLabel =
    period === 'month'
      ? formatYearMonthSlash(safeYields.referenceMonth)
      : String(safeYields.referenceYear);

  const realizedCents =
    period === 'month'
      ? safeYields.realized.monthCents
      : safeYields.realized.yearCents;

  const hasAnyYearRealized =
    safeYields.realized.yearCents > 0 || safeYields.realized.byAccount.length > 0;
  const hasAnyProjected = safeYields.projected.byAccount.length > 0;
  const isCompletelyEmpty = !hasAnyYearRealized && !hasAnyProjected;

  const unifiedRows = useMemo<UnifiedYieldAccountRow[]>(() => {
    const rowMap = new Map<string, UnifiedYieldAccountRow>();

    for (const item of safeYields.realized.byAccount) {
      const realizedPeriodCents =
        period === 'month' ? item.monthCents : item.yearCents;
      const activeAccount = item.isArchived
        ? null
        : (activeAccountMap.get(item.accountId) ?? null);

      rowMap.set(item.accountId, {
        accountId: item.accountId,
        displayName: formatWalletAccountDisplayName(
          item.accountName,
          item.accountRole,
        ),
        accountRole: item.accountRole,
        isArchived: item.isArchived,
        realizedPeriodCents,
        realizedYearCents: item.yearCents,
        cdiPercentBps: activeAccount?.cdiPercentBps ?? null,
        irRateBps: null,
        projectedNextMonthYieldCents: null,
        projected12MonthsYieldCents: null,
        activeAccount,
      });
    }

    for (const item of safeYields.projected.byAccount) {
      const existing = rowMap.get(item.accountId);
      const activeAccount = activeAccountMap.get(item.accountId) ?? null;

      if (existing) {
        existing.cdiPercentBps = item.cdiPercentBps;
        existing.irRateBps = item.irRateBps;
        existing.projectedNextMonthYieldCents =
          item.projectedNextMonthYieldCents;
        existing.projected12MonthsYieldCents = item.projected12MonthsYieldCents;
        if (!existing.activeAccount && activeAccount) {
          existing.activeAccount = activeAccount;
        }
      } else {
        rowMap.set(item.accountId, {
          accountId: item.accountId,
          displayName: formatWalletAccountDisplayName(
            item.accountName,
            item.accountRole,
          ),
          accountRole: item.accountRole,
          isArchived: false,
          realizedPeriodCents: 0,
          realizedYearCents: 0,
          cdiPercentBps: item.cdiPercentBps,
          irRateBps: item.irRateBps,
          projectedNextMonthYieldCents: item.projectedNextMonthYieldCents,
          projected12MonthsYieldCents: item.projected12MonthsYieldCents,
          activeAccount,
        });
      }
    }

    return Array.from(rowMap.values()).sort((a, b) => {
      if (b.realizedPeriodCents !== a.realizedPeriodCents) {
        return b.realizedPeriodCents - a.realizedPeriodCents;
      }
      const projDiff =
        (b.projected12MonthsYieldCents ?? 0) -
        (a.projected12MonthsYieldCents ?? 0);
      if (projDiff !== 0) {
        return projDiff;
      }
      if (b.realizedYearCents !== a.realizedYearCents) {
        return b.realizedYearCents - a.realizedYearCents;
      }
      return a.displayName.localeCompare(b.displayName, 'pt-BR');
    });
  }, [
    activeAccountMap,
    period,
    safeYields.projected.byAccount,
    safeYields.realized.byAccount,
  ]);

  return (
    <Card aria-label="Rendimentos da carteira">
      <div className="flex items-center justify-between gap-2 px-4 py-3.5">
        <h2 className="text-sm font-bold text-text-primary">
          Rendimentos da carteira
        </h2>
        <SegmentedControl
          label="Período de rendimentos realizados"
          options={[
            { value: 'month', label: 'Mês' },
            { value: 'year', label: 'Ano' },
          ]}
          value={period}
          onValueChange={(val) => setPeriod(val === 'year' ? 'year' : 'month')}
          size="sm"
        />
      </div>

      <CardDivider />

      {isCompletelyEmpty ? (
        <div className="p-5 text-center space-y-3">
          <p className="text-xs text-text-secondary">
            {firstYieldEligiblePocket
              ? 'Nenhuma caixinha com % CDI ou rendimento registrado.'
              : 'Nenhuma caixinha com rendimento cadastrada.'}
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              if (firstYieldEligiblePocket) {
                onSelectAccount(firstYieldEligiblePocket);
              } else {
                onCreateAccount();
              }
            }}
          >
            {firstYieldEligiblePocket ? 'Configurar rendimento' : 'Criar caixinha'}
          </Button>
        </div>
      ) : (
        <>
          <CardContent className="p-4 sm:p-5">
            <span className="block text-xs font-semibold text-text-secondary">
              Realizado em {periodLabel}
            </span>
            <strong
              className={`money-value whitespace-nowrap block text-2xl sm:text-3xl font-extrabold tracking-tight mt-1 ${
                realizedCents > 0
                  ? 'text-semantic-positive'
                  : 'text-text-secondary'
              }`}
            >
              {realizedCents > 0
                ? `+${formatCentsToBRL(realizedCents)}`
                : formatCentsToBRL(0)}
            </strong>
            <p className="text-xs text-text-muted tabular-nums mt-1">
              CDI {formatBpsPercent(cdi.annualRateBps, 2)} a.a. · líquido de IR
              {cdi.isFallback ? ' · CDI em cache' : ''}
            </p>

            <div className="grid grid-cols-2 gap-2.5 mt-3.5">
              <div className="rounded-control bg-surface-subtle px-2.5 sm:px-3 py-2.5 min-w-0">
                <span className="block text-xs text-text-muted">
                  Projeção mensal
                </span>
                <strong
                  className={`money-value whitespace-nowrap block text-sm font-bold mt-0.5 ${
                    safeYields.projected.nextMonthCents > 0
                      ? 'text-semantic-positive'
                      : 'text-text-secondary'
                  }`}
                >
                  +{formatCentsToBRL(safeYields.projected.nextMonthCents)}/mês
                </strong>
              </div>

              <div className="rounded-control bg-surface-subtle px-2.5 sm:px-3 py-2.5 min-w-0">
                <span className="block text-xs text-text-muted">
                  Projeção 12 meses
                </span>
                <strong
                  className={`money-value whitespace-nowrap block text-sm font-bold mt-0.5 ${
                    safeYields.projected.next12MonthsCents > 0
                      ? 'text-semantic-positive'
                      : 'text-text-secondary'
                  }`}
                >
                  +{formatCentsToBRL(safeYields.projected.next12MonthsCents)}
                </strong>
              </div>
            </div>
          </CardContent>

          <CardDivider />

          {realizedCents === 0 ? (
            <p className="px-4 py-2.5 text-xs text-text-secondary border-b border-border-hairline">
              Nenhum rendimento registrado em {periodLabel}.
            </p>
          ) : null}

          <div>
            {unifiedRows.map((row) => {
              const isClickable = !row.isArchived && row.activeAccount !== null;
              const hasProjection =
                row.projectedNextMonthYieldCents !== null &&
                row.projected12MonthsYieldCents !== null &&
                row.irRateBps !== null;

              const metadata = hasProjection ? (
                <>
                  <span className="money-value whitespace-nowrap">
                    Proj. +{formatCentsToBRL(row.projectedNextMonthYieldCents!)}/mês
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="money-value whitespace-nowrap">
                    +{formatCentsToBRL(row.projected12MonthsYieldCents!)}/12m
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="whitespace-nowrap">
                    IR {formatBpsPercent(row.irRateBps!, 1)}
                  </span>
                </>
              ) : !row.isArchived && row.accountRole === 'bills_pocket' ? (
                period === 'month' &&
                row.realizedPeriodCents === 0 &&
                row.realizedYearCents > 0 ? (
                  <>
                    <span className="money-value whitespace-nowrap">
                      Ano: +{formatCentsToBRL(row.realizedYearCents)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">Saldo volátil</span>
                  </>
                ) : (
                  'Saldo volátil · sem projeção'
                )
              ) : period === 'month' &&
                row.realizedPeriodCents === 0 &&
                row.realizedYearCents > 0 ? (
                <span className="money-value whitespace-nowrap">
                  Ano: +{formatCentsToBRL(row.realizedYearCents)}
                </span>
              ) : row.isArchived ? (
                'Histórico realizado'
              ) : (
                'Sem % CDI configurado'
              );

              return (
                <ListRow
                  key={row.accountId}
                  title={
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span>{row.displayName}</span>
                      {row.isArchived ? (
                        <Badge variant="neutral">Arquivada</Badge>
                      ) : row.cdiPercentBps !== null ? (
                        <Badge variant="neutral">
                          {formatCdiPercent(row.cdiPercentBps)}
                        </Badge>
                      ) : null}
                    </span>
                  }
                  metadata={metadata}
                  value={
                    row.realizedPeriodCents > 0
                      ? `+${formatCentsToBRL(row.realizedPeriodCents)}`
                      : formatCentsToBRL(0)
                  }
                  valueTone={row.realizedPeriodCents > 0 ? 'positive' : 'muted'}
                  trailingSlot={
                    isClickable ? (
                      <ChevronRightIcon size={16} className="text-text-muted" />
                    ) : undefined
                  }
                  onClick={
                    isClickable
                      ? () => onSelectAccount(row.activeAccount!)
                      : undefined
                  }
                  actionLabel={
                    isClickable ? `Abrir ações de ${row.displayName}` : undefined
                  }
                />
              );
            })}
          </div>
        </>
      )}
    </Card>
  );
}
