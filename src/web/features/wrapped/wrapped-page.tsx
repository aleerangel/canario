import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { WrappedResponseDto } from '@domain/contracts/wrapped';
import { addMonthsToYearMonth } from '@domain/date';
import {
  AppShellHeaderLeft,
  Badge,
  Button,
  ChevronLeftIcon,
  ChevronRightIcon,
  MonthPicker,
  Skeleton,
  TrendingUpIcon,
  cn,
  formatCentsToBRL,
} from '@web/components/ui';
import { ScreenStateView } from '@web/features/shared/screen-state-view';
import {
  formatBpsPercent,
  formatIsoDateShort,
  formatSignedBpsPercent,
  formatYearMonthLong,
  formatYearMonthShort,
  getCurrentYearMonth,
} from '@web/lib/format';
import { useWrappedQuery } from './use-wrapped';

export interface WrappedPageProps {
  initialMonth?: string;
  onNavigate?: (path: string) => void;
}

interface WrappedSlide {
  id: string;
  title: string;
  surfaceClass: string;
  content: ReactNode;
}

function formatSignedCurrency(cents: number): string {
  if (cents > 0) {
    return `+ ${formatCentsToBRL(cents)}`;
  }
  if (cents < 0) {
    return `- ${formatCentsToBRL(Math.abs(cents))}`;
  }
  return formatCentsToBRL(0);
}

function buildWrappedSlides(data: WrappedResponseDto): WrappedSlide[] {
  const monthLong = formatYearMonthLong(data.month);
  const prevMonthShort = formatYearMonthShort(data.previousMonth);
  const { summary, topExpenseCategories, largestExpense, pocketsSaved, commercial } = data;

  const balancePositive = summary.balanceCents >= 0;
  const savingsLabel =
    summary.savingsRateBps !== null
      ? formatBpsPercent(summary.savingsRateBps, 1)
      : '—';

  const slides: WrappedSlide[] = [
    {
      id: 'summary',
      title: 'Resumo do mês',
      surfaceClass: 'surface-hero-liquidity',
      content: (
        <>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              {monthLong} · Resumo
            </p>
            <p
              className={cn(
                'money-value text-4xl font-extrabold tracking-tight leading-tight mt-2.5 mb-1.5',
                summary.savingsRateBps !== null && summary.savingsRateBps >= 0
                  ? 'text-semantic-positive'
                  : 'text-semantic-danger',
              )}
            >
              {savingsLabel}
            </p>
            <p className="text-sm text-text-secondary">
              {summary.savingsRateBps !== null
                ? 'foi a sua taxa de economia no mês'
                : 'sem entradas consolidadas no mês para cálculo da taxa'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 mt-6">
            <div className="rounded-fab bg-surface-subtle/80 border border-border-hairline p-3.5">
              <p className="text-xs text-text-secondary">Entradas</p>
              <p className="money-value text-base font-extrabold text-semantic-positive mt-1">
                {formatCentsToBRL(summary.incomeCents)}
              </p>
              {summary.incomeChangeBps !== null ? (
                <p className="text-xs text-text-muted tabular-nums mt-1">
                  {formatSignedBpsPercent(summary.incomeChangeBps)} vs {prevMonthShort}
                </p>
              ) : null}
            </div>

            <div className="rounded-fab bg-surface-subtle/80 border border-border-hairline p-3.5">
              <p className="text-xs text-text-secondary">Despesas líquidas</p>
              <p className="money-value text-base font-extrabold text-text-primary mt-1">
                {formatCentsToBRL(summary.expenseCents)}
              </p>
              {summary.expenseChangeBps !== null ? (
                <p className="text-xs text-text-muted tabular-nums mt-1">
                  {formatSignedBpsPercent(summary.expenseChangeBps)} vs {prevMonthShort}
                </p>
              ) : null}
            </div>

            <div className="col-span-2 rounded-fab bg-surface-subtle/80 border border-border-hairline p-3.5">
              <p className="text-xs text-text-secondary">Balanço final consolidado</p>
              <p
                className={cn(
                  'money-value text-lg font-extrabold mt-1',
                  balancePositive ? 'text-semantic-positive' : 'text-semantic-danger',
                )}
              >
                {formatSignedCurrency(summary.balanceCents)}
              </p>
            </div>
          </div>
        </>
      ),
    },
    {
      id: 'categories',
      title: 'Top categorias',
      surfaceClass: 'bg-surface-card',
      content: (
        <>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Top categorias
            </p>
            <p className="money-value text-4xl font-extrabold tracking-tight leading-tight text-text-primary mt-2.5 mb-1.5">
              {formatCentsToBRL(summary.expenseCents)}
            </p>
            <p className="text-sm text-text-secondary">em despesas líquidas no mês</p>
          </div>

          <div className="space-y-2 mt-6">
            {topExpenseCategories.length > 0 ? (
              topExpenseCategories.slice(0, 3).map((category, index) => (
                <div
                  key={category.categoryId ?? `${category.name}-${index}`}
                  className="rounded-fab bg-surface-subtle/80 border border-border-hairline px-3.5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text-primary truncate">
                      {index + 1}. {category.name}
                    </p>
                    <p className="text-xs text-text-muted tabular-nums">
                      {formatBpsPercent(category.shareBps, 1)} das despesas
                    </p>
                  </div>
                  <span className="money-value text-sm font-extrabold text-text-primary shrink-0">
                    {formatCentsToBRL(category.amountCents)}
                  </span>
                </div>
              ))
            ) : (
              <div className="rounded-fab bg-surface-subtle/80 border border-border-hairline p-3.5 text-xs text-text-secondary">
                Nenhuma despesa categorizada neste mês.
              </div>
            )}

            {largestExpense ? (
              <div className="rounded-fab bg-semantic-warning-soft border border-semantic-warning-border px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-semantic-warning">
                    Maior gasto único
                  </p>
                  <span className="text-xs text-text-secondary tabular-nums">
                    {formatIsoDateShort(largestExpense.paidDate)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3 mt-1">
                  <p className="text-sm font-bold text-text-primary truncate">
                    {largestExpense.description}
                  </p>
                  <span className="money-value text-sm font-extrabold text-text-primary shrink-0">
                    {formatCentsToBRL(largestExpense.amountCents)}
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        </>
      ),
    },
    {
      id: 'pockets',
      title: 'Patrimônio & Caixinhas',
      surfaceClass: 'bg-surface-card',
      content: (
        <>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Patrimônio &amp; Caixinhas
            </p>
            <p
              className={cn(
                'money-value text-4xl font-extrabold tracking-tight leading-tight mt-2.5 mb-1.5',
                pocketsSaved.totalSavedCents >= 0
                  ? 'text-semantic-positive'
                  : 'text-semantic-danger',
              )}
            >
              {formatSignedCurrency(pocketsSaved.totalSavedCents)}
            </p>
            <p className="text-sm text-text-secondary">
              guardados nas suas caixinhas em {formatYearMonthShort(data.month)}
            </p>
          </div>

          <div className="space-y-2.5 mt-6">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-fab bg-surface-subtle/80 border border-border-hairline p-3.5">
                <p className="text-xs text-text-secondary">Aportes líquidos</p>
                <p className="money-value text-base font-extrabold text-text-primary mt-1">
                  {formatSignedCurrency(pocketsSaved.transfersNetCents)}
                </p>
              </div>
              <div className="rounded-fab bg-surface-subtle/80 border border-border-hairline p-3.5">
                <p className="text-xs text-text-secondary">Rendimentos</p>
                <p className="money-value text-base font-extrabold text-semantic-positive mt-1">
                  {formatSignedCurrency(pocketsSaved.yieldCents)}
                </p>
              </div>
            </div>

            {pocketsSaved.byPocket.length > 0 ? (
              <div className="space-y-1.5">
                {pocketsSaved.byPocket.slice(0, 3).map((pocket) => (
                  <div
                    key={pocket.accountId}
                    className="rounded-fab bg-surface-subtle/80 border border-border-hairline px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-sm font-semibold text-text-primary truncate">
                        {pocket.name}
                      </span>
                      <Badge
                        variant={
                          pocket.role === 'emergency_reserve' ? 'positive' : 'info'
                        }
                      >
                        {pocket.role === 'emergency_reserve' ? 'Reserva' : 'Meta'}
                      </Badge>
                    </div>
                    <span className="money-value text-sm font-bold text-semantic-positive shrink-0">
                      {formatSignedCurrency(pocket.savedCents)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-fab bg-surface-subtle/80 border border-border-hairline p-3.5 text-xs text-text-secondary">
                Sem aportes ou rendimentos registrados em caixinhas neste mês.
              </div>
            )}
          </div>
        </>
      ),
    },
  ];

  if (commercial !== null) {
    slides.push({
      id: 'commercial',
      title: 'Destaque Comercial',
      surfaceClass: 'surface-hero-liquidity',
      content: (
        <>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Destaque Comercial
            </p>
            <p className="money-value text-4xl font-extrabold tracking-tight leading-tight text-semantic-positive mt-2.5 mb-1.5">
              {formatCentsToBRL(commercial.revenueCents)}
            </p>
            <p className="text-sm text-text-secondary">
              faturamento efetivamente recebido no caixa ({commercial.salesCount}{' '}
              {commercial.salesCount === 1 ? 'venda' : 'vendas'})
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 mt-6">
            <div className="rounded-fab bg-surface-subtle/80 border border-border-hairline p-3.5">
              <p className="text-xs text-text-secondary">Lucro líquido</p>
              <p
                className={cn(
                  'money-value text-base font-extrabold mt-1',
                  commercial.netProfitCents >= 0
                    ? 'text-semantic-positive'
                    : 'text-semantic-danger',
                )}
              >
                {formatCentsToBRL(commercial.netProfitCents)}
              </p>
            </div>

            <div className="rounded-fab bg-surface-subtle/80 border border-border-hairline p-3.5">
              <p className="text-xs text-text-secondary">Despesas com.</p>
              <p className="money-value text-base font-extrabold text-text-primary mt-1">
                {formatCentsToBRL(commercial.expensesCents)}
              </p>
            </div>

            <div className="col-span-2 rounded-fab bg-surface-subtle/80 border border-border-hairline p-3.5">
              <p className="text-xs text-text-secondary">Top cliente do mês</p>
              {commercial.topClient ? (
                <div className="flex items-baseline justify-between gap-2 mt-1">
                  <p className="text-sm font-extrabold text-text-primary truncate">
                    {commercial.topClient.name}
                  </p>
                  <span className="money-value text-sm font-extrabold text-semantic-positive shrink-0">
                    {formatCentsToBRL(commercial.topClient.receivedCents)}
                  </span>
                </div>
              ) : (
                <p className="text-xs text-text-muted mt-1">
                  Nenhum recebimento associado a cliente neste mês.
                </p>
              )}
            </div>
          </div>
        </>
      ),
    });
  }

  return slides;
}

export function WrappedPage({ initialMonth, onNavigate }: WrappedPageProps) {
  const defaultClosedMonth = useMemo(
    () => addMonthsToYearMonth(getCurrentYearMonth(), -1),
    [],
  );
  const [month, setMonth] = useState<string>(initialMonth ?? defaultClosedMonth);
  const [activeIndex, setActiveIndex] = useState<number>(0);

  const wrappedQuery = useWrappedQuery(month);
  const data = wrappedQuery.data;

  const slides = useMemo(() => {
    if (!data || !data.hasData) {
      return [];
    }
    return buildWrappedSlides(data);
  }, [data]);

  const safeIndex = slides.length > 0 ? Math.min(activeIndex, slides.length - 1) : 0;

  const handleChangeMonth = useCallback((delta: number) => {
    setMonth((prev) => addMonthsToYearMonth(prev, delta));
    setActiveIndex(0);
  }, []);

  const handleStep = useCallback(
    (delta: number) => {
      if (slides.length === 0) {
        return;
      }
      setActiveIndex((prev) => Math.max(0, Math.min(slides.length - 1, prev + delta)));
    },
    [slides.length],
  );

  useEffect(() => {
    if (slides.length === 0) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleStep(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        handleStep(-1);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleStep, slides.length]);

  const currentSlide = slides[safeIndex];
  const isFirst = safeIndex === 0;
  const isLast = slides.length > 0 && safeIndex === slides.length - 1;

  return (
    <section className="max-w-[460px] mx-auto space-y-4">
      <AppShellHeaderLeft>
        <h1 className="truncate text-base lg:text-xl font-extrabold tracking-tight text-text-primary">
          Retrospectiva
        </h1>
      </AppShellHeaderLeft>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <MonthPicker
            label={formatYearMonthShort(month)}
            onPrevious={() => handleChangeMonth(-1)}
            onNext={() => handleChangeMonth(1)}
          />
          <p className="text-xs text-text-secondary truncate hidden sm:block">
            {formatYearMonthLong(month)}
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => onNavigate?.('/painel')}
        >
          Fechar
        </Button>
      </div>

      {wrappedQuery.isPending ? (
        <div role="status" aria-busy="true" aria-label="Carregando retrospectiva" className="space-y-3">
          <div className="flex gap-1.5">
            <Skeleton rounded="pill" className="h-1.5 flex-1" />
            <Skeleton rounded="pill" className="h-1.5 flex-1" />
            <Skeleton rounded="pill" className="h-1.5 flex-1" />
            <Skeleton rounded="pill" className="h-1.5 flex-1" />
          </div>
          <Skeleton rounded="card" className="h-[460px] w-full" />
        </div>
      ) : wrappedQuery.isError || !data ? (
        <ScreenStateView
          state="error"
          icon={<TrendingUpIcon size={24} />}
          emptyTitle="Retrospectiva"
          emptyDescription=""
          errorTitle="Não foi possível carregar a retrospectiva"
          errorDescription="Nenhum saldo foi alterado. Verifique sua conexão e tente novamente."
          onRetry={() => {
            void wrappedQuery.refetch();
          }}
        />
      ) : !data.hasData || !currentSlide ? (
        <ScreenStateView
          state="empty"
          icon={<TrendingUpIcon size={24} />}
          emptyTitle="Sem movimentações neste mês"
          emptyDescription={`Não há lançamentos consolidados em ${formatYearMonthLong(month)} para montar a retrospectiva.`}
          emptyActionLabel="Voltar ao Painel"
          onEmptyAction={() => onNavigate?.('/painel')}
        />
      ) : (
        <div className="space-y-4">
          {/* Barra de progresso segmentada (DS-COMP-006) */}
          <div
            role="tablist"
            aria-label="Cartões da retrospectiva"
            className="flex gap-1.5"
          >
            {slides.map((slide, index) => {
              const filled = index <= safeIndex;
              const isCurrent = index === safeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  aria-label={`Cartão ${index + 1} de ${slides.length}: ${slide.title}`}
                  onClick={() => setActiveIndex(index)}
                  className="flex-1 min-h-11 py-4 flex items-center cursor-pointer group"
                >
                  <span className="block w-full h-1.5 rounded-pill bg-surface-elevated overflow-hidden">
                    <span
                      className={cn(
                        'block h-full rounded-pill transition-all duration-200',
                        filled ? 'w-full bg-text-primary' : 'w-0 bg-text-primary',
                      )}
                    />
                  </span>
                </button>
              );
            })}
          </div>

          {/* Cartão imersivo */}
          <article
            aria-live="polite"
            aria-label={`${currentSlide.title} (${safeIndex + 1} de ${slides.length})`}
            className={cn(
              'rounded-card border border-border-strong shadow-dialog p-6 min-h-[440px] flex flex-col justify-between relative overflow-hidden',
              currentSlide.surfaceClass,
            )}
          >
            {currentSlide.content}

            <div className="pt-5 mt-5 border-t border-border-hairline flex items-center justify-between text-xs text-text-muted tabular-nums">
              <span>Canário · {formatYearMonthShort(data.month)}</span>
              <span>
                {safeIndex + 1} / {slides.length}
              </span>
            </div>
          </article>

          {/* Navegação Anterior / Próximo */}
          <div className="grid grid-cols-2 gap-2.5">
            <Button
              variant="secondary"
              disabled={isFirst}
              onClick={() => handleStep(-1)}
            >
              <ChevronLeftIcon size={16} />
              <span>Anterior</span>
            </Button>

            {isLast ? (
              <Button variant="primary" onClick={() => onNavigate?.('/painel')}>
                <span>Concluir</span>
              </Button>
            ) : (
              <Button variant="primary" onClick={() => handleStep(1)}>
                <span>Próximo</span>
                <ChevronRightIcon size={16} />
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
