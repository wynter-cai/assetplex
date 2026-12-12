import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/layout/PageHeader';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AssemblyEmptyState } from '@/components/assembly/AssemblyEmptyState';
import { AssemblyView } from '@/components/assembly/AssemblyView';
import { AssetDetailDrawer } from '@/components/assets/AssetDetailDrawer';
import { AssetListView } from '@/components/assets/AssetListView';
import { TOOL_DISPLAY_NAME } from '@/components/connections/tool-display';
import { api } from '@/lib/api';
import { pickCategory, useAssetCategories } from '@/lib/use-asset-categories';
import type { AssemblyItem, AssetListItem, ToolStatus } from '@/types/api';
import Vault from './Vault';

type AssetView = 'assembly' | 'list';

function viewFromSearch(params: URLSearchParams): AssetView {
  const requested = params.get('view');
  // 旧版资产库已下线：旧链接一律落到清单，不再提供入口
  if (requested === 'legacy') return 'list';
  if (requested === 'assembly' || requested === 'list') return requested;
  // 旧类别/搜索/详情链接继续进入原列表，不让 T9 改变既有行为。
  return params.has('category') || params.has('q') || params.has('asset') ? 'list' : 'assembly';
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function connected(tools: ToolStatus[]): ToolStatus[] {
  return tools.filter((tool) => tool.installed && tool.enabled !== false);
}

export default function Assets(): JSX.Element {
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedTool, setSelectedTool] = useState('vault');
  const view = viewFromSearch(searchParams);
  const assemblyEnabled = view === 'assembly';
  const { categories } = useAssetCategories();
  const categoryParam = searchParams.get('category');
  // 外部类别（技能/子代理/裁决准则）仍走各自专用视图，能力不因清单迁移而丢失（D7）
  const externalCategory =
    categoryParam !== null && pickCategory(categories, categoryParam)?.external === true;

  useEffect(() => {
    if (searchParams.get('view') !== 'legacy') return;
    const params = new URLSearchParams(searchParams);
    params.set('view', 'list');
    setSearchParams(params, { replace: true });
  }, [searchParams, setSearchParams]);

  // 装配层条目 → 详情抽屉（C6）：条目字段不足，按 id 回查完整清单行
  const assetParam = searchParams.get('asset');
  const assetsQuery = useQuery({
    queryKey: ['assets', 'list'],
    queryFn: () => api.listAssetsDetailed(),
    enabled: assemblyEnabled,
  });
  const linkedAsset = useMemo<AssetListItem | null>(() => {
    if (assetParam === null) return null;
    const items = assetsQuery.data?.items ?? [];
    return items.find((item) => item.id === assetParam || item.hubPath === assetParam) ?? null;
  }, [assetParam, assetsQuery.data]);
  const assetLookupSettled =
    assetParam !== null &&
    (assetsQuery.isError || (assetsQuery.data !== undefined && !assetsQuery.isLoading));
  const assemblyMissingId = assetLookupSettled && linkedAsset === null ? assetParam : null;
  // 未分发到全部工具的资产数：读取中或失败时不显示徽标（spec 02）
  const undistributedCount =
    assetsQuery.isLoading || assetsQuery.isError
      ? null
      : (assetsQuery.data?.items ?? []).filter(
          (item) =>
            item.distribution !== null && item.distribution.synced < item.distribution.total,
        ).length;
  const assemblyTriggerRef = useRef<HTMLElement | null>(null);
  const assemblyScrollRef = useRef<HTMLDivElement | null>(null);
  const assemblyScrollTop = useRef(0);

  const openAssemblyItem = (item: AssemblyItem): void => {
    assemblyTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    assemblyScrollTop.current = assemblyScrollRef.current?.scrollTop ?? 0;
    const params = new URLSearchParams(searchParams);
    params.set('view', 'assembly');
    params.set('asset', item.id);
    setSearchParams(params, { replace: true });
  };

  const closeAssemblyDetail = (): void => {
    const params = new URLSearchParams(searchParams);
    params.delete('asset');
    setSearchParams(params, { replace: true });
    if (assemblyScrollRef.current !== null) {
      assemblyScrollRef.current.scrollTop = assemblyScrollTop.current;
    }
  };

  const toolsQuery = useQuery({
    queryKey: ['tools'],
    queryFn: api.getTools,
    enabled: assemblyEnabled,
  });
  const connectedTools = useMemo(() => connected(toolsQuery.data?.tools ?? []), [toolsQuery.data]);
  const activeTool = selectedTool === 'vault' || connectedTools.some((tool) => tool.name === selectedTool)
    ? selectedTool
    : 'vault';

  const assemblyQuery = useQuery({
    queryKey: ['assembly', activeTool],
    queryFn: () => api.getAssembly(activeTool),
    enabled: assemblyEnabled,
  });

  const changeView = (next: AssetView): void => {
    const params = new URLSearchParams(searchParams);
    params.set('view', next);
    setSearchParams(params);
  };

  const tools = toolsQuery.data?.tools;
  const toolOptions = connectedTools.map((tool) => (
    <Button
      key={tool.name}
      type="button"
      size="sm"
      variant={activeTool === tool.name ? 'default' : 'outline'}
      aria-pressed={activeTool === tool.name}
      onClick={() => setSelectedTool(tool.name)}
    >
      {TOOL_DISPLAY_NAME[tool.name] ?? tool.name}
    </Button>
  ));
  const emptyVault = activeTool === 'vault' && assemblyQuery.data !== undefined
    && assemblyQuery.data.layers.every((layer) => layer.count === 0);

  return (
    <div className="flex h-full min-w-0 flex-col gap-4">
      {view === 'assembly' && (
        <PageHeader
          title="资产查看"
          subtitle="装配视图看模型每次启动按什么顺序读你；资产清单看每个东西的具体内容。"
        />
      )}
      <Tabs
        value={view}
        onValueChange={(value) => changeView(value as AssetView)}
        className="shrink-0"
      >
        <TabsList aria-label="资产查看方式" className="h-auto w-full justify-start rounded-lg p-1 sm:w-auto">
          <TabsTrigger value="assembly">装配视图</TabsTrigger>
          <TabsTrigger value="list">资产清单</TabsTrigger>
        </TabsList>
      </Tabs>

      {view === 'list' && !externalCategory ? (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <AssetListView />
        </div>
      ) : view === 'list' && externalCategory ? (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Vault />
        </div>
      ) : (
        <div
          ref={assemblyScrollRef}
          data-testid="assembly-scroll"
          className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto"
        >
          <section aria-label="工具切换" className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-medium text-muted-foreground">装配视角</span>
              <div role="group" aria-label="装配视角" className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={activeTool === 'vault' ? 'default' : 'outline'}
                  aria-pressed={activeTool === 'vault'}
                  onClick={() => setSelectedTool('vault')}
                >
                  我的资产箱
                </Button>
                {toolOptions}
              </div>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              我的资产箱 = 完整来源；某个工具 = 它启动时实际读到的顺序
            </p>
            {toolsQuery.isLoading && <p role="status" className="mt-2 text-xs text-muted-foreground">正在读取工具列表…</p>}
            {tools !== undefined && connectedTools.length === 0 && (
              <p className="mt-2 text-xs text-muted-foreground">连接工具后可看到各工具的实际装载顺序</p>
            )}
            {toolsQuery.isError && (
              <p role="alert" className="mt-2 text-xs text-destructive">
                工具列表暂时无法读取，当前仅显示我的资产箱。
              </p>
            )}
          </section>

          {assemblyQuery.isLoading && (
            <div role="status" className="rounded-lg border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
              正在读取装配数据…
            </div>
          )}
          {assemblyQuery.isError && (
            <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-6">
              <p className="text-sm text-destructive">装配数据读取失败：{errorText(assemblyQuery.error)}</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => void assemblyQuery.refetch()}>
                重试
              </Button>
            </div>
          )}
          {emptyVault && <AssemblyEmptyState />}
          {assemblyQuery.data !== undefined && !emptyVault && (
            <AssemblyView
              data={assemblyQuery.data}
              connectedToolCount={toolsQuery.isLoading ? null : connectedTools.length}
              undistributedCount={undistributedCount}
              onSelect={openAssemblyItem}
            />
          )}

          <AssetDetailDrawer
            asset={linkedAsset}
            open={linkedAsset !== null}
            onClose={closeAssemblyDetail}
            returnFocusRef={assemblyTriggerRef}
          />

          {assemblyMissingId !== null && (
            <div className="fixed inset-0 z-50 flex items-center justify-center" data-testid="assembly-missing-overlay">
              <div
                className="absolute inset-0 bg-foreground/30"
                aria-hidden="true"
                onClick={closeAssemblyDetail}
              />
              <div
                role="alertdialog"
                aria-label="资产不存在或已被移动"
                className="relative z-10 w-full max-w-sm rounded-lg border bg-background p-5 text-center shadow-xl"
              >
                <p className="text-sm font-semibold">资产不存在或已被移动</p>
                <p className="mt-1 break-all text-xs text-muted-foreground">{assemblyMissingId}</p>
                <Button size="sm" className="mt-4" onClick={closeAssemblyDetail}>
                  关闭
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
