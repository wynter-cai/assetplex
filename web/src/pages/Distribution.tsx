/**
 * 分发分发页（redesign-asset-lifecycle T13-2，spec H1）
 *
 * 上半回答「连了哪些工具、各自分发到什么程度、能接哪些类别」，
 * 下半回答「这次会写什么、要不要写」。工具连接管理仍在 /distribution/tools。
 */

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, RefreshCw, Settings2 } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/layout/PageHeader';
import { TOOL_DISPLAY_NAME } from '@/components/connections/tool-display';
import { ToolSyncCard } from '@/components/distribution/ToolSyncCard';
import { PendingPlan } from '@/components/distribution/PendingPlan';
import { SyncActionBar } from '@/components/sync/SyncActionBar';
import { SyncPreviewDialog } from '@/components/sync/SyncPreviewDialog';
import { SyncResultCard } from '@/components/sync/SyncResultCard';
import { actionableCount, pendingItems } from '@/components/sync/sync-display';
import { useAssetCategories } from '@/lib/use-asset-categories';
import { summarizeImpact } from '@/lib/sync-impact';
import type { SyncPlan, ToolAssetCounts } from '@/types/api';

export default function Distribution(): JSX.Element {
  const queryClient = useQueryClient();
  const { categories } = useAssetCategories();
  /** 默认全部勾选，因此只记「被取消」的工具，避免计划到达后覆盖用户操作 */
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [dryRun, setDryRun] = useState(false);
  /** 影响预览确认框（T19，spec H2）：执行模式先预览确认，确认前零写入 */
  const [previewOpen, setPreviewOpen] = useState(false);
  /** 冲突区的本地处理记录：仅提示这次怎么走，不改后端契约 */
  const [conflictNotes, setConflictNotes] = useState<Map<string, string>>(new Map());

  const toolsQuery = useQuery({ queryKey: ['tools'], queryFn: api.getTools });
  const planQuery = useQuery({ queryKey: ['sync-plan'], queryFn: () => api.getSyncPlan() });
  const candidatesQuery = useQuery({
    queryKey: ['distribution-tools'],
    queryFn: api.getDistributionTools,
  });

  const tools = toolsQuery.data?.tools ?? [];
  const connected = useMemo(() => tools.filter((tool) => tool.installed && tool.enabled !== false), [tools]);

  const details = useQueries({
    queries: connected.map((tool) => ({
      queryKey: ['tool-detail', tool.name],
      queryFn: () => api.getToolDetail(tool.name),
      enabled: connected.length > 0,
    })),
  });
  const countByTool = useMemo(() => {
    const map = new Map<string, ToolAssetCounts | null | undefined>();
    details.forEach((query, i) => {
      // 未返回 = 读取中；返回了但没有计数 = 服务端读不到，两者界面文案不同
      const value = query.data === undefined
        ? (query.isPending ? undefined : null)
        : query.data.assetCounts ?? null;
      map.set(connected[i].name, value);
    });
    return map;
  }, [details, connected]);

  const plans = planQuery.data?.plans ?? [];
  const planByTool = useMemo(() => {
    const map = new Map<string, SyncPlan>();
    for (const plan of plans) map.set(plan.tool, plan);
    return map;
  }, [plans]);
  const pendingByTool = useMemo(() => {
    const map = new Map<string, number>();
    for (const plan of plans) map.set(plan.tool, actionableCount(plan));
    return map;
  }, [plans]);

  const candidateByTool = useMemo(
    () => new Map((candidatesQuery.data?.tools ?? []).map((item) => [item.name, item])),
    [candidatesQuery.data],
  );

  const pendingPlans = useMemo(
    () => connected
      .map((tool) => planByTool.get(tool.name))
      .filter((plan): plan is SyncPlan => plan !== undefined && actionableCount(plan) > 0),
    [connected, planByTool],
  );
  const targetPlans = pendingPlans.filter((plan) => !excluded.has(plan.tool));
  const targets = targetPlans.map((plan) => plan.tool);
  const impact = summarizeImpact(targets.length, targetPlans);

  const pendingCount = pendingPlans.reduce((sum, plan) => sum + pendingItems(plan).length, 0);
  const involvedAssets = new Set(
    pendingPlans.flatMap((plan) => pendingItems(plan).map((item) => item.item.relativePath)),
  ).size;
  const conflictEntries = pendingPlans.flatMap((plan) =>
    plan.items
      .filter((item) => item.warning !== undefined)
      .map((item) => ({
        tool: plan.tool,
        relativePath: item.item.relativePath,
        warning: item.warning ?? '',
      })),
  );
  const conflictCount = conflictEntries.length;
  const conflictsByTool = new Map<string, number>();
  for (const entry of conflictEntries) {
    conflictsByTool.set(entry.tool, (conflictsByTool.get(entry.tool) ?? 0) + 1);
  }
  const consistentCount = details.reduce((sum, query) => {
    const counts = query.data?.assetCounts;
    if (counts === undefined || counts === null) return sum;
    return sum + Object.values(counts.byCategory).reduce((inner, value) => inner + value.synced, 0);
  }, 0);
  const unconnectedTools = tools.filter((tool) => !(tool.installed && tool.enabled !== false));
  const unconnectedNames = unconnectedTools
    .map((tool) => TOOL_DISPLAY_NAME[tool.name] ?? candidateByTool.get(tool.name)?.displayName ?? tool.name)
    .join('、');

  const noteConflict = (key: string, text: string): void => {
    setConflictNotes((prev) => {
      const next = new Map(prev);
      if (text === '') next.delete(key);
      else next.set(key, text);
      return next;
    });
  };

  const runMutation = useMutation({
    mutationFn: () => api.runSync(targets, dryRun, { backup: true }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['sync-plan'] });
      void queryClient.invalidateQueries({ queryKey: ['tool-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['sync-history'] });
    },
  });

  const toggle = (name: string): void => {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const unconnected = tools.length - connected.length;
  const results = runMutation.data?.results ?? [];
  const planLoading = planQuery.isPending || toolsQuery.isPending;

  return (
    <div className="flex h-full flex-col gap-4">
      <PageHeader
        title="分发"
        subtitle="看哪些内容还没分发到工具，确认后一次写过去；不会上传任何内容"
        actions={
          <>
            <div className="flex items-center gap-2 rounded-md border px-3 py-1.5">
              <span className="text-xs text-muted-foreground select-none">预览模式</span>
              <span className="text-xs text-muted-foreground">开启后只计算差异、不写入文件</span>
              <Switch checked={dryRun} onCheckedChange={setDryRun} aria-label="预览模式" />
            </div>
            <Link
              to="/distribution/tools"
              className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm hover:bg-accent"
            >
              <Settings2 className="h-4 w-4" />
              工具连接管理
            </Link>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void queryClient.invalidateQueries({ queryKey: ['sync-plan'] });
                void queryClient.invalidateQueries({ queryKey: ['tools'] });
                void queryClient.invalidateQueries({ queryKey: ['tool-detail'] });
              }}
            >
              <RefreshCw className="h-4 w-4 mr-1" />
              刷新
            </Button>
          </>
        }
      />

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
        <section
          data-testid="distribution-summary"
          className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg border bg-card px-4 py-3 text-sm"
        >
          <span className="font-medium text-primary">{pendingCount} 项待分发</span>
          <span className="text-muted-foreground">涉及 {involvedAssets} 个资产</span>
          <span className="text-muted-foreground">{conflictCount} 处冲突需你确认</span>
          <span className="text-muted-foreground">已连接 {connected.length} 个工具</span>
          {consistentCount > 0 && (
            <span className="ml-auto text-xs text-muted-foreground">
              其余 {consistentCount} 项已一致
            </span>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="text-sm font-medium text-muted-foreground">已连接工具</h2>
          {toolsQuery.isPending ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-40 w-full" />)}
            </div>
          ) : connected.length === 0 ? (
            <Card>
              <CardContent className="py-6 text-sm text-muted-foreground">
                还没有连接工具，先到
                <Link to="/distribution/tools" className="mx-1 text-primary underline">工具连接管理</Link>
                连接一个。
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {connected.map((tool) => {
                  const counts = countByTool.get(tool.name);
                  const pending = pendingByTool.get(tool.name);
                  return (
                    <ToolSyncCard
                      key={tool.name}
                      tool={tool}
                      counts={counts}
                      candidate={candidateByTool.get(tool.name)}
                      pending={pending ?? (planQuery.isPending ? null : 0)}
                      conflicts={conflictsByTool.get(tool.name) ?? 0}
                      lastSyncAt={null}
                      categories={categories}
                    />
                  );
                })}
              </div>
              {unconnected > 0 && (
                <p className="text-xs text-muted-foreground">
                  另有 {unconnected} 个工具未连接：{unconnectedNames}
                </p>
              )}
            </>
          )}
        </section>

        {conflictEntries.length > 0 && (
          <section className="space-y-2" data-testid="distribution-conflicts">
            <h2 className="text-sm font-medium text-destructive">
              {conflictCount} 处冲突，分发会覆盖你在工具里改过的内容
            </h2>
            {conflictEntries.map((entry) => {
              const key = `${entry.tool}:${entry.relativePath}`;
              const note = conflictNotes.get(key);
              return (
                <div key={key} className="space-y-2 rounded-md border border-warning/30 bg-warning-soft/40 px-3 py-2">
                  <div className="text-sm">
                    <span className="font-medium">
                      {TOOL_DISPLAY_NAME[entry.tool] ?? entry.tool}
                    </span>{' '}
                    <span className="text-muted-foreground">{entry.relativePath}</span>
                  </div>
                  {entry.warning !== '' && (
                    <p className="text-xs text-muted-foreground">{entry.warning}</p>
                  )}
                  {note !== undefined && <p className="text-xs text-warning">{note}</p>}
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => setPreviewOpen(true)}>
                      看差异
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setExcluded((prev) => new Set(prev).add(entry.tool));
                        noteConflict(key, `已把 ${TOOL_DISPLAY_NAME[entry.tool] ?? entry.tool} 移出本次分发`);
                      }}
                    >
                      保留工具里的版本
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setExcluded((prev) => {
                          const next = new Set(prev);
                          next.delete(entry.tool);
                          return next;
                        });
                        noteConflict(key, '本次会用资产箱的版本覆盖');
                      }}
                    >
                      用资产箱的覆盖
                    </Button>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        <section className="space-y-2" data-testid="distribution-pending">
          <h2 className="text-sm font-medium text-muted-foreground">待分发清单</h2>
          {planLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}
            </div>
          ) : pendingPlans.length === 0 ? (
            <Card>
              <CardContent className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                <CheckCircle2 className="h-5 w-5 text-success" />
                所有已连接工具均已是最新状态
              </CardContent>
            </Card>
          ) : (
            pendingPlans.map((plan) => (
              <PendingPlan
                key={plan.tool}
                plan={plan}
                checked={!excluded.has(plan.tool)}
                onToggle={() => toggle(plan.tool)}
              />
            ))
          )}
          {!planLoading && pendingPlans.length > 0 && (
            <p className="text-xs text-muted-foreground">
              共 {pendingCount} 项待分发，取消勾选可把本次分发留给部分工具。
            </p>
          )}
        </section>

        {results.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-sm font-medium text-muted-foreground">最近执行结果</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {results.map((result) => <SyncResultCard key={result.tool} result={result} />)}
            </div>
          </section>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        分发只会写本地文件，不会上传任何内容。每次分发前自动备份原文件，可在系统设置 → 版本与回退撤回。
      </p>

      <SyncActionBar
        selectedCount={targets.length}
        impact={impact}
        dryRun={dryRun}
        pending={runMutation.isPending}
        onRun={() => {
          // 预览模式只计算不写入，直接走原链路；执行模式先弹影响预览，确认才写
          if (dryRun) runMutation.mutate();
          else setPreviewOpen(true);
        }}
      />

      <SyncPreviewDialog
        open={previewOpen}
        plans={targetPlans}
        pending={runMutation.isPending}
        onConfirm={() => {
          setPreviewOpen(false);
          runMutation.mutate();
        }}
        onCancel={() => setPreviewOpen(false)}
      />
    </div>
  );
}
