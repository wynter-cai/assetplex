/** 装配资产清单只读缓存（redesign-asset-lifecycle T7-T8）。 */

import type { AssemblyAsset } from './assembly-view.js';

const CACHE_TTL_MS = 30_000;

interface CacheEntry {
  at: number;
  promise: Promise<AssemblyAsset[]>;
}

let cache: CacheEntry | null = null;

/** 写入通道复用 invalidateDistributionIndex() 时一并失效。 */
export function invalidateAssemblyCache(): void {
  cache = null;
}

/** 缓存正文与深度资源；并发请求共用加载，失败不缓存。 */
export async function loadCachedAssemblyAssets(
  loader: () => Promise<AssemblyAsset[]>,
  now: () => number = Date.now,
): Promise<AssemblyAsset[]> {
  const at = now();
  if (cache !== null && at - cache.at < CACHE_TTL_MS) return cache.promise;

  const entry: CacheEntry = { at, promise: loader() };
  cache = entry;
  try {
    return await entry.promise;
  } catch (err) {
    if (cache === entry) cache = null;
    throw err;
  }
}
