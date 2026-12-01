/**
 * 分发同步页（redesign-asset-lifecycle T13-2，spec H1）
 *
 * 上半回答「连了哪些工具、各自同步到什么程度、能接哪些类别」，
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

  const runMutation = useMutation({
    mutationFn: () => api.runSync(targets, dryRun),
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
        title="分发同步"
        subtitle="已连接工具的同步状况一目了然，确认后一键推送到各工具"
        actions={
          <>
            <div className="flex items-center gap-2 rounded-md border px-3 py-1.5">
              <span className="text-xs text-muted-foreground select-none">预览模式</span>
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
                      categories={categories}
                    />
                  );
                })}
              </div>
              {unconnected > 0 && (
                <p className="text-xs text-muted-foreground">另有 {unconnected} 个工具未连接</p>
              )}
            </>
          )}
        </section>

        <section className="space-y-2" data-testid="distribution-pending">
          <h2 className="text-sm font-medium text-muted-foreground">待同步清单</h2>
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
              共 {pendingPlans.reduce((sum, plan) => sum + pendingItems(plan).length, 0)} 项待写入，
              取消勾选可把本次同步留给部分工具。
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
