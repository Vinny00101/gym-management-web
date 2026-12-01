import type { Logger } from '@nestjs/common';
import type { Cache } from 'cache-manager';

type WarnLogger = Pick<Logger, 'warn'>;

function formatCacheError(error: unknown): string {
  return error instanceof Error
    ? (error.stack ?? error.message)
    : String(error);
}

export async function safeCacheGet<T>(
  cache: Cache | undefined,
  key: string,
  logger: WarnLogger,
): Promise<T | undefined> {
  if (!cache) {
    return undefined;
  }
  try {
    const value = await cache.get<T>(key);
    return value ?? undefined;
  } catch (error: unknown) {
    logger.warn(
      `Falha ao ler o cache da chave "${key}": ${formatCacheError(error)}`,
    );
    return undefined;
  }
}

export async function safeCacheSet<T>(
  cache: Cache | undefined,
  key: string,
  value: T,
  ttlMs: number,
  logger: WarnLogger,
): Promise<void> {
  if (!cache) {
    return;
  }
  try {
    await cache.set(key, value, ttlMs);
  } catch (error: unknown) {
    logger.warn(
      `Falha ao gravar o cache da chave "${key}": ${formatCacheError(error)}`,
    );
  }
}

export async function safeCacheDel(
  cache: Cache | undefined,
  keys: string | string[],
  logger: WarnLogger,
): Promise<void> {
  if (!cache) {
    return;
  }
  const keyList = Array.isArray(keys) ? [...new Set(keys)] : [keys];
  if (keyList.length === 0) {
    return;
  }
  try {
    await Promise.all(keyList.map((key) => cache.del(key)));
  } catch (error: unknown) {
    logger.warn(
      `Falha ao invalidar o cache das chaves "${keyList.join(', ')}": ${formatCacheError(error)}`,
    );
  }
}
