import { useMemo, useState } from 'react';
import type { CategoryDto } from '@domain/contracts/categories';
import type {
  BudgetWithProgressDto,
  RecurrenceDto,
} from '@domain/contracts/planning';
import { addMonthsToYearMonth } from '@domain/date';
import type { BudgetKind, BudgetScope } from '@domain/planning';
import {
  AppShellHeaderLeft,
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  Badge,
  Button,
  Card,
  CardDivider,
  CardHeader,
  ChevronRightIcon,
  CreditCardIcon,
  MonthPicker,
  PlanningIcon,
  PlusIcon,
  ProgressBar,
  SegmentedControl,
  Skeleton,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  cn,
  formatCentsToBRL,
  type SegmentedControlOption,
} from '@web/components/ui';
import { useMeQuery } from '@web/features/auth/use-session';
import { useCardsQuery } from '@web/features/cards/use-cards';
import { AllocationRulesSheet } from '@web/features/planning/allocation-rules-sheet';
import {
  AllocationSuggestionSheet,
  type AllocationSuggestionSheetContext,
} from '@web/features/planning/allocation-suggestion-sheet';
import { BudgetSheet } from '@web/features/planning/budget-sheet';
import { CategorySheet } from '@web/features/planning/category-sheet';
import { RecurrenceSheet } from '@web/features/planning/recurrence-sheet';
import { usePlanningOverviewQuery } from '@web/features/planning/use-planning';
import { ScreenStateView } from '@web/features/shared/screen-state-view';
import { useAccountsQuery } from '@web/features/wallet/use-wallet';
import {
  formatBpsPercent,
  formatYearMonthShort,
  getCurrentYearMonth,
} from '@web/lib/format';

type PlanningTab = 'recurrences' | 'budgets' | 'categories';
type CategoryScopeFilter = 'all' | 'personal' | 'business';

const BUDGET_SCOPE_OPTIONS: readonly SegmentedControlOption<BudgetScope>[] = [
  { value: 'all', label: 'Todos' },
  { value: 'personal', label: 'Pessoal' },
  { value: 'business', label: 'Comercial' },
];

const CATEGORY_TYPE_LABELS: Record<CategoryDto['type'], string> = {
  expense: 'Saída',
  income: 'Entrada',
  both: 'Entrada e saída',
};

const SCOPE_LABELS: Record<'personal' | 'business', string> = {
  personal: 'Pessoal',
  business: 'Comercial',
};

function formatDayTwoDigits(day: number): string {
  return String(day).padStart(2, '0');
}

function PlanningLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Carregando planejamento"
      className="space-y-4"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6">
        <Skeleton rounded="card" className="h-56 w-full" />
        <Skeleton rounded="card" className="h-56 w-full" />
      </div>
    </div>
  );
}

export function PlanningPage() {
  const meQuery = useMeQuery();
  const commercialEnabled = meQuery.data?.user.businessModeEnabled ?? false;

  const [activeTab, setActiveTab] = useState<PlanningTab>('recurrences');
  const [month, setMonth] = useState<string>(() => getCurrentYearMonth());
  const [budgetScope, setBudgetScope] = useState<BudgetScope>('all');
  const [categoryScopeFilter, setCategoryScopeFilter] =
    useState<CategoryScopeFilter>('all');
  const [includeArchivedCategories, setIncludeArchivedCategories] = useState(false);

  // Modais e folhas
  const [recurrenceSheetOpen, setRecurrenceSheetOpen] = useState(false);
  const [editingRecurrence, setEditingRecurrence] = useState<RecurrenceDto | null>(
    null,
  );
  const [rulesRecurrence, setRulesRecurrence] = useState<RecurrenceDto | null>(null);
  const [allocationContext, setAllocationContext] =
    useState<AllocationSuggestionSheetContext | null>(null);

  const [budgetSheetOpen, setBudgetSheetOpen] = useState(false);
  const [budgetSheetKind, setBudgetSheetKind] = useState<BudgetKind>('expense_cap');
  const [editingBudget, setEditingBudget] = useState<BudgetWithProgressDto | null>(
    null,
  );

  const [categorySheetOpen, setCategorySheetOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryDto | null>(null);

  const effectiveBudgetScope: BudgetScope = commercialEnabled ? budgetScope : 'all';

  const planningQuery = usePlanningOverviewQuery({
    month,
    scope: effectiveBudgetScope,
    includeArchivedCategories,
    includeInactive: true,
  });

  const accountsQuery = useAccountsQuery();
  const cardsQuery = useCardsQuery();

  const data = planningQuery.data;
  const accounts = useMemo(
    () => accountsQuery.data?.accounts ?? [],
    [accountsQuery.data],
  );
  const cards = useMemo(() => cardsQuery.data?.cards ?? [], [cardsQuery.data]);
  const categories = useMemo(() => data?.categories ?? [], [data]);
  const recurrences = useMemo(() => data?.recurrences ?? [], [data]);
  const budgets = useMemo(() => data?.budgets ?? [], [data]);

  const incomeRecurrences = useMemo(
    () => recurrences.filter((rec) => rec.kind === 'income'),
    [recurrences],
  );
  const expenseRecurrences = useMemo(
    () => recurrences.filter((rec) => rec.kind === 'expense'),
    [recurrences],
  );
  const hasAnyAllocationRules = useMemo(
    () => incomeRecurrences.some((rec) => rec.allocationRules.length > 0),
    [incomeRecurrences],
  );

  const expenseCaps = useMemo(
    () => budgets.filter((b) => b.budgetKind === 'expense_cap'),
    [budgets],
  );
  const savingsGoals = useMemo(
    () => budgets.filter((b) => b.budgetKind === 'savings_goal'),
    [budgets],
  );

  const filteredCategories = useMemo(() => {
    return categories.filter((cat) => {
      if (!commercialEnabled && cat.scope === 'business') {
        return false;
      }
      if (categoryScopeFilter !== 'all' && cat.scope !== categoryScopeFilter) {
        return false;
      }
      return true;
    });
  }, [categories, commercialEnabled, categoryScopeFilter]);

  const expectedIncomeCents =
    data?.expectedIncomeByScope[effectiveBudgetScope] ?? 0;

  function openNewRecurrence() {
    setEditingRecurrence(null);
    setRecurrenceSheetOpen(true);
  }

  function openEditRecurrence(rec: RecurrenceDto) {
    setEditingRecurrence(rec);
    setRecurrenceSheetOpen(true);
  }

  function openApplyAllocations(rec: RecurrenceDto) {
    setAllocationContext({
      recurrenceId: rec.id,
      recurrenceLabel: rec.description,
      receivedAmountCents: rec.amountCents,
      sourceAccountId: rec.accountId,
    });
  }

  function openNewBudget(kind: BudgetKind) {
    setEditingBudget(null);
    setBudgetSheetKind(kind);
    setBudgetSheetOpen(true);
  }

  function openEditBudget(budget: BudgetWithProgressDto) {
    setEditingBudget(budget);
    setBudgetSheetKind(budget.budgetKind);
    setBudgetSheetOpen(true);
  }

  function openNewCategory() {
    setEditingCategory(null);
    setCategorySheetOpen(true);
  }

  function openEditCategory(cat: CategoryDto) {
    setEditingCategory(cat);
    setCategorySheetOpen(true);
  }

  function handlePrimaryAdd() {
    if (activeTab === 'recurrences') {
      openNewRecurrence();
    } else if (activeTab === 'budgets') {
      openNewBudget('expense_cap');
    } else {
      openNewCategory();
    }
  }

  const primaryAddLabel =
    activeTab === 'recurrences'
      ? 'Recorrência'
      : activeTab === 'budgets'
        ? 'Orçamento'
        : 'Categoria';

  const statusFallback = planningQuery.isPending ? (
    <PlanningLoadingSkeleton />
  ) : planningQuery.isError || !data ? (
    <ScreenStateView
      state="error"
      icon={<PlanningIcon size={24} />}
      emptyTitle="Planejar"
      emptyDescription=""
      errorTitle="Erro ao carregar planejamento"
      errorDescription="Nenhuma regra foi alterada. Verifique sua conexão e tente novamente."
      onRetry={() => planningQuery.refetch()}
    />
  ) : null;

  return (
    <div className="space-y-4">
      <AppShellHeaderLeft>
        <h1 className="truncate text-base lg:text-xl font-extrabold tracking-tight text-text-primary">
          Planejar
        </h1>
      </AppShellHeaderLeft>

      {/* Navegação por 3 sub-abas + ação contextual */}
      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as PlanningTab)}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <TabsList className="grid w-full sm:w-auto sm:min-w-[360px] max-w-[480px] grid-cols-3 bg-surface-card">
            <TabsTrigger value="recurrences" className="min-h-11 lg:min-h-9">
              Recorrências
            </TabsTrigger>
            <TabsTrigger value="budgets" className="min-h-11 lg:min-h-9">
              Orçamentos
            </TabsTrigger>
            <TabsTrigger value="categories" className="min-h-11 lg:min-h-9">
              Categorias
            </TabsTrigger>
          </TabsList>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handlePrimaryAdd}
            className="min-h-11 lg:min-h-9 rounded-pill px-3.5 border-accent-interactive bg-accent-interactive-soft text-accent-interactive hover:bg-accent-interactive-soft/80"
          >
            <PlusIcon size={15} />
            <span>{primaryAddLabel}</span>
          </Button>
        </div>

        {/* ==================== ABA 1: RECORRÊNCIAS ==================== */}
        <TabsContent value="recurrences">
          {statusFallback ?? (recurrences.length === 0 ? (
                <ScreenStateView
                  state="empty"
                  icon={<PlanningIcon size={24} />}
                  emptyTitle="Nenhuma recorrência cadastrada"
                  emptyDescription="Cadastre suas receitas recorrentes com regras de distribuição e suas despesas fixas."
                  emptyActionLabel="Nova recorrência"
                  onEmptyAction={openNewRecurrence}
                />
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 items-start">
                  {/* Card Entradas recorrentes */}
                  <Card aria-label="Entradas recorrentes">
                    <CardHeader className="pb-3">
                      <h2 className="text-section font-bold tracking-tight text-text-primary">
                        Entradas recorrentes
                      </h2>
                      {hasAnyAllocationRules ? (
                        <Badge variant="positive">Com distribuição</Badge>
                      ) : null}
                    </CardHeader>
                    <CardDivider />

                    {incomeRecurrences.length === 0 ? (
                      <div className="px-4 py-6 text-center space-y-2.5">
                        <p className="text-xs text-text-muted">
                          Nenhuma entrada recorrente cadastrada.
                        </p>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="min-h-11 lg:min-h-9"
                          onClick={openNewRecurrence}
                        >
                          Adicionar entrada recorrente
                        </Button>
                      </div>
                    ) : (
                      <div>
                        {incomeRecurrences.map((rec, index) => {
                          const rulesCount = rec.allocationRules.length;
                          const freqLabel =
                            rec.frequency === 'monthly' ? 'Mensal' : 'Anual';
                          const pessText =
                            rec.pessimisticDay !== null
                              ? ` (pessimista dia ${formatDayTwoDigits(rec.pessimisticDay)})`
                              : '';

                          return (
                            <div
                              key={rec.id}
                              className={cn(
                                'flex items-center gap-2 px-4 py-3 transition-colors hover:bg-row-hover',
                                index < incomeRecurrences.length - 1 &&
                                  'border-b border-border-hairline',
                                !rec.active && 'opacity-60',
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => openEditRecurrence(rec)}
                                className="flex-1 min-w-0 flex items-center gap-3 text-left bg-transparent border-0 p-0 min-h-11 cursor-pointer"
                              >
                                <div className="h-9 w-9 rounded-control bg-semantic-positive-soft text-semantic-positive grid place-items-center shrink-0">
                                  <ArrowDownLeftIcon size={17} />
                                </div>

                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-body-compact font-semibold text-text-primary">
                                      {rec.description}
                                    </span>
                                    {!rec.active ? (
                                      <Badge variant="neutral">Pausada</Badge>
                                    ) : null}
                                    {rulesCount > 0 ? (
                                      <Badge variant="info">
                                        {rulesCount}{' '}
                                        {rulesCount === 1 ? 'regra' : 'regras'}
                                      </Badge>
                                    ) : null}
                                  </div>
                                  <p className="text-xs text-text-secondary mt-0.5 tabular-nums">
                                    {freqLabel} · Dia{' '}
                                    {formatDayTwoDigits(rec.expectedDay)}
                                    {pessText}
                                    {rec.accountName ? ` · ${rec.accountName}` : ''}
                                  </p>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="money-value text-sm font-bold text-semantic-positive">
                                    + {formatCentsToBRL(rec.amountCents)}
                                  </span>
                                  <ChevronRightIcon
                                    size={15}
                                    className="text-text-muted"
                                  />
                                </div>
                              </button>

                              {rulesCount > 0 ? (
                                <Button
                                  type="button"
                                  variant="row-action"
                                  size="sm"
                                  aria-label={`Distribuir ${rec.description}`}
                                  onClick={() => openApplyAllocations(rec)}
                                  className="min-h-11 lg:min-h-9 shrink-0"
                                >
                                  Distribuir
                                </Button>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </Card>

                  {/* Card Despesas fixas */}
                  <Card aria-label="Despesas fixas">
                    <CardHeader className="pb-3">
                      <h2 className="text-section font-bold tracking-tight text-text-primary">
                        Despesas fixas
                      </h2>
                      <span className="text-xs font-medium text-text-secondary tabular-nums">
                        Próx. 60 dias
                      </span>
                    </CardHeader>
                    <CardDivider />

                    {expenseRecurrences.length === 0 ? (
                      <div className="px-4 py-6 text-center space-y-2.5">
                        <p className="text-xs text-text-muted">
                          Nenhuma despesa fixa cadastrada.
                        </p>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="min-h-11 lg:min-h-9"
                          onClick={openNewRecurrence}
                        >
                          Adicionar despesa fixa
                        </Button>
                      </div>
                    ) : (
                      <div>
                        {expenseRecurrences.map((rec, index) => {
                          const freqLabel =
                            rec.frequency === 'monthly' ? 'Mensal' : 'Anual';
                          const targetLabel =
                            rec.accountName ?? rec.creditCardName ?? 'Sem conta';

                          return (
                            <button
                              key={rec.id}
                              type="button"
                              onClick={() => openEditRecurrence(rec)}
                              className={cn(
                                'w-full flex items-center gap-3 px-4 py-3 min-h-[60px] text-left bg-transparent border-0 transition-colors hover:bg-row-hover cursor-pointer',
                                index < expenseRecurrences.length - 1 &&
                                  'border-b border-border-hairline',
                                !rec.active && 'opacity-60',
                              )}
                            >
                              <div className="h-9 w-9 rounded-control bg-surface-subtle text-text-secondary grid place-items-center shrink-0">
                                {rec.creditCardId ? (
                                  <CreditCardIcon size={17} />
                                ) : (
                                  <ArrowUpRightIcon size={17} />
                                )}
                              </div>

                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-body-compact font-semibold text-text-primary">
                                    {rec.description}
                                  </span>
                                  {!rec.active ? (
                                    <Badge variant="neutral">Pausada</Badge>
                                  ) : null}
                                </div>
                                <p className="text-xs text-text-secondary mt-0.5 tabular-nums">
                                  {freqLabel} · Dia{' '}
                                  {formatDayTwoDigits(rec.expectedDay)} ·{' '}
                                  {targetLabel}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="money-value text-sm font-bold text-text-primary">
                                  {formatCentsToBRL(rec.amountCents)}
                                </span>
                                <ChevronRightIcon
                                  size={15}
                                  className="text-text-muted"
                                />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </Card>
                </div>
              ))}
            </TabsContent>

            {/* ==================== ABA 2: ORÇAMENTOS ==================== */}
            <TabsContent value="budgets">
              {statusFallback ?? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <MonthPicker
                    label={formatYearMonthShort(month)}
                    onPrevious={() =>
                      setMonth((prev) => addMonthsToYearMonth(prev, -1))
                    }
                    onNext={() =>
                      setMonth((prev) => addMonthsToYearMonth(prev, 1))
                    }
                  />

                  {commercialEnabled ? (
                    <SegmentedControl
                      size="sm"
                      label="Escopo dos orçamentos"
                      options={BUDGET_SCOPE_OPTIONS}
                      value={effectiveBudgetScope}
                      onValueChange={setBudgetScope}
                    />
                  ) : null}
                </div>

                {/* Faixa Receita Prevista do Mês */}
                <div className="flex items-center justify-between gap-3 rounded-card bg-surface-card border border-border-hairline px-4 py-3">
                  <span className="text-xs sm:text-sm font-medium text-text-secondary">
                    Receita prevista do mês
                  </span>
                  <strong className="money-value text-base font-bold text-semantic-positive">
                    {formatCentsToBRL(expectedIncomeCents)}
                  </strong>
                </div>

                {expenseCaps.length === 0 && savingsGoals.length === 0 ? (
                  <ScreenStateView
                    state="empty"
                    icon={<PlanningIcon size={24} />}
                    emptyTitle="Nenhum orçamento configurado"
                    emptyDescription="Defina tetos de despesas por categoria ou metas mensais de dinheiro guardado."
                    emptyActionLabel="Criar orçamento"
                    onEmptyAction={() => openNewBudget('expense_cap')}
                  />
                ) : (
                  <Card aria-label="Tetos de despesas e metas de dinheiro guardado">
                    {/* Seção Tetos de despesas */}
                    <CardHeader className="pb-3">
                      <h2 className="text-section font-bold tracking-tight text-text-primary">
                        Tetos de despesas
                      </h2>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => openNewBudget('expense_cap')}
                        className="min-h-11 lg:min-h-9 rounded-pill px-3"
                      >
                        <PlusIcon size={14} />
                        <span>Teto</span>
                      </Button>
                    </CardHeader>
                    <CardDivider />

                    {expenseCaps.length === 0 ? (
                      <div className="px-4 py-5 text-center text-xs text-text-muted">
                        Nenhum teto de despesa configurado para este recorte.
                      </div>
                    ) : (
                      <div>
                        {expenseCaps.map((cap, index) => {
                          const displayPct = Math.round(cap.plannedPercentBps / 100);
                          const isExceeded =
                            cap.status === 'exceeded' || displayPct >= 100;
                          const isWarning =
                            !isExceeded &&
                            (cap.status === 'warning' || displayPct >= 80);
                          const pctClass = isExceeded
                            ? 'text-semantic-danger'
                            : isWarning
                              ? 'text-semantic-warning'
                              : 'text-text-secondary';
                          const hasPendingDelta =
                            cap.plannedTotalCents > cap.consolidatedCents;
                          const capName = cap.categoryName ?? 'Todas as despesas';

                          return (
                            <button
                              key={cap.id}
                              type="button"
                              onClick={() => openEditBudget(cap)}
                              className={cn(
                                'w-full px-4 py-3.5 text-left bg-transparent border-0 transition-colors hover:bg-row-hover cursor-pointer space-y-2',
                                index < expenseCaps.length - 1 &&
                                  'border-b border-border-hairline',
                              )}
                            >
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                  <span className="text-body-compact font-semibold text-text-primary">
                                    {capName}
                                  </span>
                                  {cap.mode === 'percent_of_expected_income' ? (
                                    <Badge variant="neutral">
                                      {formatBpsPercent(cap.targetValue, 0)}
                                    </Badge>
                                  ) : null}
                                  {commercialEnabled && cap.scope !== 'all' ? (
                                    <Badge variant="neutral">
                                      {SCOPE_LABELS[cap.scope]}
                                    </Badge>
                                  ) : null}
                                </div>

                                <div className="flex items-baseline gap-2 shrink-0 tabular-nums">
                                  <span className="money-value text-xs text-text-secondary">
                                    {formatCentsToBRL(cap.consolidatedCents)} /{' '}
                                    {formatCentsToBRL(cap.resolvedTargetCents)}
                                  </span>
                                  <span
                                    className={cn(
                                      'text-xs font-bold tabular-nums',
                                      pctClass,
                                    )}
                                  >
                                    {displayPct}%
                                  </span>
                                </div>
                              </div>

                              <ProgressBar
                                variant="expense-cap"
                                value={cap.plannedTotalCents}
                                max={Math.max(1, cap.resolvedTargetCents)}
                                label={`Progresso do teto de ${capName}`}
                              />

                              {hasPendingDelta ? (
                                <p className="money-value text-xs text-text-muted text-right">
                                  Prev. {formatCentsToBRL(cap.plannedTotalCents)}
                                </p>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <CardDivider />

                    {/* Seção Metas de dinheiro guardado */}
                    <CardHeader className="pb-3">
                      <h2 className="text-section font-bold tracking-tight text-text-primary">
                        Metas de dinheiro guardado
                      </h2>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => openNewBudget('savings_goal')}
                        className="min-h-11 lg:min-h-9 rounded-pill px-3"
                      >
                        <PlusIcon size={14} />
                        <span>Meta</span>
                      </Button>
                    </CardHeader>
                    <CardDivider />

                    {savingsGoals.length === 0 ? (
                      <div className="px-4 py-5 text-center text-xs text-text-muted">
                        Nenhuma meta mensal de aporte configurada ainda.
                      </div>
                    ) : (
                      <div>
                        {savingsGoals.map((goal, index) => {
                          const displayPct = Math.round(
                            goal.consolidatedPercentBps / 100,
                          );
                          const goalName =
                            goal.targetAccountName ??
                            'Aportes mensais em caixinhas';

                          return (
                            <button
                              key={goal.id}
                              type="button"
                              onClick={() => openEditBudget(goal)}
                              className={cn(
                                'w-full px-4 py-3.5 text-left bg-transparent border-0 transition-colors hover:bg-row-hover cursor-pointer space-y-2',
                                index < savingsGoals.length - 1 &&
                                  'border-b border-border-hairline',
                              )}
                            >
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                  <span className="text-body-compact font-semibold text-text-primary">
                                    {goalName}
                                  </span>
                                  {goal.mode === 'percent_of_expected_income' ? (
                                    <Badge variant="positive">
                                      {formatBpsPercent(goal.targetValue, 0)} da
                                      receita
                                    </Badge>
                                  ) : null}
                                </div>

                                <div className="flex items-baseline gap-2 shrink-0 tabular-nums">
                                  <span className="money-value text-xs text-text-secondary">
                                    {formatCentsToBRL(goal.consolidatedCents)} /{' '}
                                    {formatCentsToBRL(goal.resolvedTargetCents)}
                                  </span>
                                  <span className="text-xs font-bold tabular-nums text-semantic-positive">
                                    {displayPct}%
                                  </span>
                                </div>
                              </div>

                              <ProgressBar
                                variant="goal"
                                value={goal.consolidatedCents}
                                max={Math.max(1, goal.resolvedTargetCents)}
                                label={`Progresso da meta ${goalName}`}
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </Card>
                )}
              </div>
              )}
            </TabsContent>

            {/* ==================== ABA 3: CATEGORIAS ==================== */}
            <TabsContent value="categories">
              {statusFallback ?? (
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {commercialEnabled ? (
                    <div
                      role="group"
                      aria-label="Filtrar categorias por escopo"
                      className="flex items-center gap-2"
                    >
                      {(
                        [
                          { id: 'all', label: 'Todas' },
                          { id: 'personal', label: 'Pessoal' },
                          { id: 'business', label: 'Comercial' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={categoryScopeFilter === opt.id}
                          onClick={() => setCategoryScopeFilter(opt.id)}
                          className={cn(
                            'pressable inline-flex items-center justify-center min-h-11 lg:min-h-9 px-3.5 rounded-pill text-xs font-semibold border cursor-pointer',
                            categoryScopeFilter === opt.id
                              ? 'bg-accent-interactive-soft border-accent-interactive text-accent-interactive'
                              : 'bg-surface-card border-border-hairline text-text-secondary hover:text-text-primary',
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div />
                  )}

                  <Switch
                    id="show-archived-categories"
                    label="Mostrar arquivadas"
                    checked={includeArchivedCategories}
                    onCheckedChange={setIncludeArchivedCategories}
                  />
                </div>

                {filteredCategories.length === 0 ? (
                  <ScreenStateView
                    state="empty"
                    icon={<PlanningIcon size={24} />}
                    emptyTitle="Nenhuma categoria encontrada"
                    emptyDescription="Crie categorias para classificar suas entradas e saídas com precisão."
                    emptyActionLabel="Nova categoria"
                    onEmptyAction={openNewCategory}
                  />
                ) : (
                  <Card aria-label="Lista de categorias">
                    <div>
                      {filteredCategories.map((cat, index) => {
                        const isArchived = Boolean(cat.archivedAt);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => openEditCategory(cat)}
                            className={cn(
                              'w-full flex items-center justify-between gap-3 px-4 py-3 min-h-[60px] text-left bg-transparent border-0 transition-colors hover:bg-row-hover cursor-pointer',
                              index < filteredCategories.length - 1 &&
                                'border-b border-border-hairline',
                              isArchived && 'opacity-60',
                            )}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-body-compact font-semibold text-text-primary">
                                  {cat.name}
                                </span>
                                <Badge
                                  variant={
                                    cat.type === 'both'
                                      ? 'info'
                                      : cat.type === 'income'
                                        ? 'positive'
                                        : 'neutral'
                                  }
                                >
                                  {CATEGORY_TYPE_LABELS[cat.type]}
                                </Badge>
                                {isArchived ? (
                                  <Badge variant="neutral">Arquivada</Badge>
                                ) : null}
                              </div>
                              <p className="text-xs text-text-secondary mt-0.5">
                                {SCOPE_LABELS[cat.scope]}
                              </p>
                            </div>

                            <ChevronRightIcon
                              size={16}
                              className="text-text-muted shrink-0"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </Card>
                )}
              </div>
              )}
            </TabsContent>
      </Tabs>

      {/* Folhas e Diálogos */}
      <RecurrenceSheet
        open={recurrenceSheetOpen}
        onOpenChange={(open) => {
          setRecurrenceSheetOpen(open);
          if (!open) {
            setEditingRecurrence(null);
          }
        }}
        recurrence={editingRecurrence}
        accounts={accounts}
        cards={cards}
        categories={categories}
        commercialEnabled={commercialEnabled}
        onOpenAllocationRules={(rec) => setRulesRecurrence(rec)}
        onOpenApplyAllocations={(rec) => openApplyAllocations(rec)}
      />

      <AllocationRulesSheet
        open={Boolean(rulesRecurrence)}
        onOpenChange={(open) => {
          if (!open) {
            setRulesRecurrence(null);
          }
        }}
        recurrence={rulesRecurrence}
        accounts={accounts}
        onRequestApplyNow={(rec) => openApplyAllocations(rec)}
      />

      <AllocationSuggestionSheet
        open={Boolean(allocationContext)}
        onOpenChange={(open) => {
          if (!open) {
            setAllocationContext(null);
          }
        }}
        context={allocationContext}
        accounts={accounts}
      />

      <BudgetSheet
        open={budgetSheetOpen}
        onOpenChange={(open) => {
          setBudgetSheetOpen(open);
          if (!open) {
            setEditingBudget(null);
          }
        }}
        initialKind={budgetSheetKind}
        budget={editingBudget}
        categories={categories}
        accounts={accounts}
        expectedIncomeByScope={
          data?.expectedIncomeByScope ?? { all: 0, personal: 0, business: 0 }
        }
        commercialEnabled={commercialEnabled}
      />

      <CategorySheet
        open={categorySheetOpen}
        onOpenChange={(open) => {
          setCategorySheetOpen(open);
          if (!open) {
            setEditingCategory(null);
          }
        }}
        category={editingCategory}
        commercialEnabled={commercialEnabled}
      />
    </div>
  );
}
