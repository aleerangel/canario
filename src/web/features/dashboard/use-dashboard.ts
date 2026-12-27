import { useQuery } from '@tanstack/react-query';
import type { DashboardScope } from '@domain/contracts/dashboard';
import {
  fetchDashboardOverview,
  type DashboardOverviewResponse,
} from '@web/lib/api-client';

export interface DashboardQueryParams {
  month: string;
  scope: DashboardScope;
  evolutionMonths: 6 | 12;
}

export const DASHBOARD_QUERY_KEYS = {
  all: ['dashboard'] as const,
  overview: (params: DashboardQueryParams) =>
    ['dashboard', 'overview', params] as const,
};

export function useDashboardQuery(
  params: DashboardQueryParams,
  options?: { enabled?: boolean },
) {
  return useQuery<DashboardOverviewResponse>({
    queryKey: DASHBOARD_QUERY_KEYS.overview(params),
    queryFn: () => fetchDashboardOverview(params),
    enabled: options?.enabled ?? true,
  });
}
