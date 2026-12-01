import { useCallback, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { PackageOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/common/ErrorState';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast-store';
import { useAssetCategories } from '@/lib/use-asset-categories';
import { useAssetDeepLink } from '@/lib/use-asset-deep-link';
import { AssetFilters } from './AssetFilters';
import { AssetTable } from './AssetTable';
import {
  DEFAULT_ASSET_LIST_FILTERS,
  filterAndSortAssets,
  isAssetListFilterActive,
} from './asset-list-model';
import type { AssetListFilters } from './asset-list-model';

interface AssetListViewProps {
  /** 切到旧版资产库：新建 / 编辑 / 删除 / 分发入口都在那里 */
  onOpenLegacy: () => void;
}

function EmptyVault(): JSX.Element {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-16 text-center">
      <PackageOpen aria-hidden="true" className="mb-4 h-10 w-10 text-muted-foreground" />
      <h2 className="text-base font-semibold">我的资产箱还没有资产</h2>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        先盘点本机工具中的身份、记忆、技能与配置，收进资产箱后即可在清单里统一查看。
      </p>
      <Button asChild className="mt-5">
        <Link to="/intake">去盘点</Link>
      </Button>
    </div>
  );
}

/**
 * 资产清单视图（redesign-asset-lifecycle T11）
 *
 * 表格列 + 动态筛选 + 两种空态；行点击写 `?asset=<id>`，由 T12 的抽屉消费。
 */
export function AssetListView({ onOpenLegacy }: AssetListViewProps): JSX.Element {
  const [searchParams, setSearchParams] = useSearchParams();
  const { categories } = useAssetCategories();
  const lockedCategory = searchParams.get('category');
  const [filters, setFilters] = useState<AssetListFilters>(DEFAULT_ASSET_LIST_FILTERS);

  const query = useQuery({
    queryKey: ['assets', 'list'],
    queryFn: () => api.listAssetsDetailed(),
  });
  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  const listReady = query.data !== undefined && !query.isLoading && !query.error;

  const effectiveFilters = useMemo<AssetListFilters>(
    () => (lockedCategory === null ? filters : { ...filters, category: lockedCategory }),
    [filters, lockedCategory],
  );
  const visibleItems = useMemo(
    () => filterAndSortAssets(items, effectiveFilters, categories),
    [items, effectiveFilters, categories],
  );

  const handleAssetMissing = useCallback((path: string): void => {
    toast.info('资产不存在或已被移动', { description: `路径：${path}` });
  }, []);

  const deepLink = useAssetDeepLink({
    assets: items,
    listReady,
    category: lockedCategory,
    searchParams,
    setSearchParams,
    onAssetMissing: handleAssetMissing,
    autoExpandEnabled: false,
  });

  const clearFilters = (): void => {
    setFilters({ ...DEFAULT_ASSET_LIST_FILTERS, category: lockedCategory ?? 'all' });
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground" role="status" aria-live="polite">
          共 {visibleItems.length} 项
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-muted-foreground">新建、编辑、删除、分发仍可在旧版资产库完成</p>
          <Button variant="outline" size="sm" onClick={onOpenLegacy}>
            旧版资产库
          </Button>
        </div>
      </div>

      {query.isLoading && (
        <div className="space-y-2" role="status" aria-live="polite">
          <p className="text-sm text-muted-foreground">正在读取资产清单…</p>
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-9 w-full rounded-md" />
          ))}
        </div>
      )}

      {query.error !== null && (
        <ErrorState onRetry={() => void query.refetch()} />
      )}

      {!query.isLoading && query.error === null && items.length === 0 && <EmptyVault />}

      {!query.isLoading && query.error === null && items.length > 0 && (
        <>
          <AssetFilters
            items={items}
            categories={categories}
            filters={effectiveFilters}
            lockedCategory={lockedCategory}
            onChange={setFilters}
          />

          {visibleItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-16 text-center">
              <h2 className="text-base font-semibold">当前筛选无结果</h2>
              <p className="mt-2 text-sm text-muted-foreground">换个类别、职能或关键词试试</p>
              <Button variant="outline" size="sm" className="mt-4" onClick={clearFilters}>
                清除筛选
              </Button>
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-auto rounded-lg border" data-testid="asset-list-scroll">
              <AssetTable
                items={visibleItems}
                categories={categories}
                selectedId={deepLink.selectedAsset?.id ?? null}
                onSelect={deepLink.openView}
              />
            </div>
          )}
        </>
      )}

      {isAssetListFilterActive(effectiveFilters) && visibleItems.length > 0 && (
        <p className="text-xs text-muted-foreground">
          已应用筛选；<button type="button" className="underline" onClick={clearFilters}>清除筛选</button>
        </p>
      )}
    </div>
  );
}
