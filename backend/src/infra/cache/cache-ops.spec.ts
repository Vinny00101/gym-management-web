import type { Cache } from 'cache-manager';
import { safeCacheDel, safeCacheGet, safeCacheSet } from './cache-ops.js';

describe('cache ops', () => {
  const logger = { warn: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('ignora operações quando não há instância de cache', async () => {
    await expect(safeCacheGet(undefined, 'k', logger)).resolves.toBeUndefined();
    await expect(
      safeCacheSet(undefined, 'k', { ok: true }, 1000, logger),
    ).resolves.toBeUndefined();
    await expect(safeCacheDel(undefined, 'k', logger)).resolves.toBeUndefined();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('faz fallback sem lançar erro quando Redis falha em get, set ou del', async () => {
    const failingCache = {
      get: vi.fn().mockRejectedValue(new Error('redis down')),
      set: vi.fn().mockRejectedValue(new Error('redis down')),
      del: vi.fn().mockRejectedValue(new Error('redis down')),
    } as unknown as Cache;

    await expect(
      safeCacheGet(failingCache, 'k', logger),
    ).resolves.toBeUndefined();
    await expect(
      safeCacheSet(failingCache, 'k', { ok: true }, 1000, logger),
    ).resolves.toBeUndefined();
    await expect(
      safeCacheDel(failingCache, ['k1', 'k1', 'k2'], logger),
    ).resolves.toBeUndefined();

    expect(failingCache.del).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledTimes(3);
  });
});
