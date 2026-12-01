import {
  adminIndicatorsKey,
  cacheKey,
  currentPlanInvalidationKeys,
  currentPlanKey,
  currentPlanPrefix,
} from './cache-keys.js';

describe('cache keys', () => {
  it('separa usuários, papéis e membros para não vazar dados entre requests', () => {
    expect(currentPlanKey(7, 'member')).not.toBe(currentPlanKey(8, 'member'));
    expect(currentPlanKey(7, 'member')).not.toBe(currentPlanKey(7, 'admin'));
    expect(currentPlanKey(2, 'trainer', 10)).not.toBe(
      currentPlanKey(2, 'trainer', 11),
    );
    expect(adminIndicatorsKey(7, 'admin')).not.toBe(
      adminIndicatorsKey(7, 'member'),
    );
  });

  it('separa indicadores por papel e por todos os filtros', () => {
    const base = {
      report: 'inactive-members' as const,
      date: '2026-10-31',
      page: 1,
      pageSize: 20,
    };

    expect(adminIndicatorsKey(1, 'admin', base)).not.toBe(
      adminIndicatorsKey(1, 'trainer', base),
    );
    expect(adminIndicatorsKey(1, 'admin', base)).not.toBe(
      adminIndicatorsKey(1, 'admin', { ...base, page: 2 }),
    );
    expect(adminIndicatorsKey(1, 'admin', base)).not.toBe(
      adminIndicatorsKey(1, 'admin', { ...base, pageSize: 50 }),
    );
    expect(
      adminIndicatorsKey(1, 'admin', {
        report: 'frequency',
        from: '2026-11-01',
        to: '2026-11-30',
      }),
    ).not.toBe(
      adminIndicatorsKey(1, 'admin', {
        report: 'frequency',
        from: '2026-10-01',
        to: '2026-11-30',
      }),
    );
    expect(
      adminIndicatorsKey(1, 'admin', {
        report: 'peak-hours',
        date: '2026-11-30',
      }),
    ).not.toBe(
      adminIndicatorsKey(1, 'admin', {
        report: 'peak-hours',
        date: '2026-11-29',
      }),
    );
  });

  it('gera chaves de invalidação deduplicadas para membro e instrutores', () => {
    expect(currentPlanInvalidationKeys(10, [2, 3, 2, null, undefined])).toEqual([
      currentPlanKey(10, 'member', 10),
      currentPlanKey(2, 'trainer', 10),
      currentPlanKey(3, 'trainer', 10),
    ]);
  });

  it('oferece prefixo estável para invalidar todos os papéis de um usuário', () => {
    const key = currentPlanKey(7, 'member');

    expect(key).toMatch(new RegExp(`^${currentPlanPrefix(7)}:`));
  });

  it('monta chaves legíveis', () => {
    expect(cacheKey('reports', 'monthly', 2026, 11)).toBe(
      'reports:monthly:2026:11',
    );
  });
});
