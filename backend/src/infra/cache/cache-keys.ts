/** Chaves de cache explícitas: nunca use apenas a URL da requisição. */

export interface ReportIndicatorFilters {
  report?: 'frequency' | 'peak-hours' | 'inactive-members';
  from?: string;
  to?: string;
  date?: string;
  page?: number;
  pageSize?: number;
}

export function cacheKey(...parts: Array<string | number>): string {
  return parts.map((part) => String(part)).join(':');
}

export function currentPlanPrefix(userId: number): string {
  return cacheKey('workout-plans', 'current', 'user', userId);
}

export function currentPlanKey(
  userId: number,
  role: string,
  memberId?: number,
): string {
  const base = cacheKey(currentPlanPrefix(userId), 'role', role);
  return memberId === undefined ? base : cacheKey(base, 'member', memberId);
}

export function currentPlanInvalidationKeys(
  memberId: number,
  instructorIds: Array<number | null | undefined>,
): string[] {
  const keys = new Set<string>([currentPlanKey(memberId, 'member', memberId)]);
  for (const instructorId of instructorIds) {
    if (instructorId !== null && instructorId !== undefined) {
      keys.add(currentPlanKey(instructorId, 'trainer', memberId));
    }
  }
  return [...keys];
}

export function adminIndicatorsKey(
  userId: number,
  role: string,
  filters?: ReportIndicatorFilters,
): string {
  const base = cacheKey(
    'reports',
    'admin-indicators',
    'user',
    userId,
    'role',
    role,
  );
  if (!filters) {
    return base;
  }

  return cacheKey(
    base,
    'report',
    filters.report ?? 'all',
    'from',
    filters.from ?? '-',
    'to',
    filters.to ?? '-',
    'date',
    filters.date ?? '-',
    'page',
    filters.page ?? '-',
    'pageSize',
    filters.pageSize ?? '-',
  );
}
