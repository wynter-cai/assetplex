/**
 * 资产收纳页（redesign-asset-lifecycle T5/T6，spec B1/B2/B3/B4/B5）
 *
 * 三步状态机：开始盘点（含扫描进度）→ 结果与勾选 → 逐项结果。
 * 盘点只读、结果页零写入：只有点「收进资产箱」才调用写接口；
 * 状态只在内存，离开或刷新后需重新盘点。
 * 内容相同标「已在箱内」默认不勾；同名不同内容标「重名」，改名或跳过后才可收进，不覆盖。
 * 部分失败：成功项不回滚，失败项留可读原因，可只重试失败项。
 */

import { useState } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StepIndicator } from '@/components/common/StepIndicator';
import { api } from '@/lib/api';
import type {
  DiscoveredCategory,
  DiscoveredItem,
  ImportItem,
  ImportResult,
  IntakeDecision,
  ToolInventory,
} from '@/types/api';

type Phase = 'idle' | 'scanning' | 'result' | 'done' | 'error';

interface IntakeState {
  phase: Phase;
  inventories: ToolInventory[];
  decisions: IntakeDecision[];
  selected: Set<string>;
  renames: Map<string, string>;
  skippedConflicts: Set<string>;
  result: ImportResult | null;
  attempted: ImportItem[];
  error: string;
}

function initialState(): IntakeState {
  return {
    phase: 'idle',
    inventories: [],
    decisions: [],
    selected: new Set<string>(),
    renames: new Map<string, string>(),
    skippedConflicts: new Set<string>(),
    result: null,
    attempted: [],
    error: '',
  };
}

const CATEGORY_LABEL: Record<DiscoveredCategory, string> = {
  identity: '身份',
  skill: '技能',
  rule: '规则',
  mcp: 'MCP',
  agent: '智能体',
  memory: '记忆',
  preference: '偏好',
};

const STATUS_LABEL: Record<ImportResult['items'][number]['status'], string> = {
  created: '成功',
  merged: '成功',
  overwritten: '成功',
  skipped: '跳过',
  error: '失败',
};

type Bucket = 'collect' | 'already' | 'conflict' | 'skip';

interface IntakeContext {
  decisions: Map<string, IntakeDecision>;
  skipped: Set<string>;
  renames: Map<string, string>;
}

function itemKey(item: DiscoveredItem): string {
  return `${item.tool}:${item.absolutePath}`;
}

function decisionKey(tool: string, hubTargetPath: string): string {
  return `${tool}:${hubTargetPath}`;
}

function contextOf(state: IntakeState): IntakeContext {
  return {
    decisions: new Map(
      state.decisions.map((decision) => [
        decisionKey(decision.tool, decision.hubTargetPath),
        decision,
      ]),
    ),
    skipped: state.skippedConflicts,
    renames: state.renames,
  };
}

function bucketFor(item: DiscoveredItem, ctx: IntakeContext): Bucket {
  const key = itemKey(item);
  if (ctx.skipped.has(key)) return 'skip';
  const decision = ctx.decisions.get(decisionKey(item.tool, item.hubTargetPath));
  if (decision !== undefined) {
    if (decision.disposition === 'already-in-vault') return 'already';
    if (decision.disposition === 'name-conflict') return 'conflict';
    return 'collect';
  }
  // 旧接口未带逐项判定时回退到扫描的 conflict 字段
  if (item.conflict === 'exists') return 'already';
  if (item.binary || item.conflict === 'differs') return 'skip';
  return 'collect';
}

/** 改名后的目标路径；未改名时保持原样，不覆盖箱内文件 */
function pathFor(item: DiscoveredItem, ctx: IntakeContext): string {
  if (bucketFor(item, ctx) !== 'conflict') return item.hubTargetPath;
  const name = (ctx.renames.get(itemKey(item)) ?? '').trim();
  if (name === '') return item.hubTargetPath;
  const slash = item.hubTargetPath.lastIndexOf('/');
  return slash >= 0 ? `${item.hubTargetPath.slice(0, slash + 1)}${name}` : name;
}

function collectable(item: DiscoveredItem, ctx: IntakeContext): boolean {
  const bucket = bucketFor(item, ctx);
  if (bucket === 'collect') return true;
  return bucket === 'conflict' && pathFor(item, ctx) !== item.hubTargetPath;
}

export default function Intake(): JSX.Element {
  const [state, setState] = useState<IntakeState>(initialState);

  const ctx = contextOf(state);
  const allItems = state.inventories
    .filter((tool) => tool.installed)
    .flatMap((tool) => tool.items);
  const toolDisplay = new Map(
    state.inventories.map((tool) => [tool.toolName, tool.displayName]),
  );
  const rows = allItems.map((item) => ({ item, bucket: bucketFor(item, ctx) }));
  const collect = rows.filter((row) => row.bucket === 'collect').map((row) => row.item);
  const already = rows.filter((row) => row.bucket === 'already').map((row) => row.item);
  const conflicts = rows.filter((row) => row.bucket === 'conflict').map((row) => row.item);
  const skipped = rows.filter((row) => row.bucket === 'skip').map((row) => row.item);
  const anySelected = allItems.some(
    (item) => collectable(item, ctx) && state.selected.has(itemKey(item)),
  );

  const startScan = async (): Promise<void> => {
    setState({ ...initialState(), phase: 'scanning' });
    try {
      const data = await api.scanToolsWithInsights();
      const inventories = data.inventories ?? [];
      const decisions = data.insights?.intakeDecisions ?? [];
      const items = inventories
        .filter((tool) => tool.installed)
        .flatMap((tool) => tool.items);
      const nextState: IntakeState = {
        ...initialState(),
        phase: 'result',
        inventories,
        decisions,
      };
      const nextCtx = contextOf(nextState);
      setState({
        ...nextState,
        selected: new Set(items.filter((item) => collectable(item, nextCtx)).map(itemKey)),
      });
    } catch (err) {
      setState({
        ...initialState(),
        phase: 'error',
        error: err instanceof Error ? err.message : '盘点失败',
      });
    }
  };

  const toggle = (item: DiscoveredItem): void => {
    if (!collectable(item, ctx)) return;
    setState((prev) => {
      const next = new Set(prev.selected);
      const key = itemKey(item);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return { ...prev, selected: next };
    });
  };

  const setRename = (item: DiscoveredItem, value: string): void => {
    setState((prev) => {
      const renames = new Map(prev.renames);
      renames.set(itemKey(item), value);
      const selected = new Set(prev.selected);
      if (value.trim() === '') selected.delete(itemKey(item));
      return { ...prev, renames, selected };
    });
  };

  const skipConflict = (item: DiscoveredItem): void => {
    setState((prev) => {
      const skippedConflicts = new Set(prev.skippedConflicts);
      skippedConflicts.add(itemKey(item));
      const selected = new Set(prev.selected);
      selected.delete(itemKey(item));
      return { ...prev, skippedConflicts, selected };
    });
  };

  const execute = async (): Promise<void> => {
    const items: ImportItem[] = allItems
      .filter((item) => collectable(item, ctx) && state.selected.has(itemKey(item)))
      .map((item) => ({
        tool: item.tool,
        absolutePath: item.absolutePath,
        hubTargetPath: pathFor(item, ctx),
        category: item.category,
        conflict: item.conflict,
        binary: item.binary,
      }));
    if (items.length === 0) return;
    try {
      const result = await api.executeImport(items);
      setState((prev) => ({ ...prev, phase: 'done', result, attempted: items }));
    } catch (err) {
      setState((prev) => ({
        ...prev,
        phase: 'error',
        error: err instanceof Error ? err.message : '收进失败',
      }));
    }
  };

  const retryFailed = async (): Promise<void> => {
    if (state.result === null) return;
    const failedPaths = new Set(
      state.result.items
        .filter((item) => item.status === 'error')
        .map((item) => item.hubTargetPath),
    );
    const retryItems = state.attempted.filter((item) => failedPaths.has(item.hubTargetPath));
    if (retryItems.length === 0) return;
    try {
      const result = await api.executeImport(retryItems);
      setState((prev) => ({ ...prev, result }));
    } catch (err) {
      setState((prev) => ({
        ...prev,
        phase: 'error',
        error: err instanceof Error ? err.message : '重试失败',
      }));
    }
  };

  const step = state.phase === 'result' ? 2 : state.phase === 'done' ? 3 : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="资产收纳"
        subtitle="盘点本机工具中的身份、技能、规则与配置，勾选后收进我的资产箱"
      />
      <StepIndicator labels={['盘点', '确认收进', '收进完成']} current={step} />

      {state.phase === 'idle' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">开始盘点</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              扫描已安装工具中的可收进资产。盘点结果不会先写入资产箱，确认后才落盘。
            </p>
            <Button onClick={startScan}>开始盘点</Button>
          </CardContent>
        </Card>
      )}

      {state.phase === 'scanning' && (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-12 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            正在盘点本机工具中的资产...
          </CardContent>
        </Card>
      )}

      {state.phase === 'error' && (
        <Card>
          <CardContent className="space-y-4 py-8">
            <p className="text-sm text-destructive">盘点或收进失败：{state.error}</p>
            <Button variant="outline" onClick={startScan}>
              <RotateCcw className="h-4 w-4 mr-1" />
              重新盘点
            </Button>
          </CardContent>
        </Card>
      )}

      {state.phase === 'result' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">盘点结果</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <span>可收进 {collect.length} 项</span>
              <span>已在箱内 {already.length} 项</span>
              <span>重名 {conflicts.length} 项</span>
              <span>跳过 {skipped.length} 项</span>
            </div>

            {collect.length === 0 && conflicts.length === 0 && (
              <div className="text-center py-8 text-muted-foreground">
                <p>没有新的可收进项</p>
                <Button className="mt-4" variant="outline" onClick={startScan}>
                  <RotateCcw className="h-4 w-4 mr-1" />
                  重新盘点
                </Button>
              </div>
            )}

            {allItems.length > 0 && (
              <div className="space-y-1">
                {rows.map(({ item, bucket }) => {
                  const key = itemKey(item);
                  const decision = ctx.decisions.get(decisionKey(item.tool, item.hubTargetPath));
                  const bucketLabel =
                    bucket === 'collect' ? '可收进'
                      : bucket === 'already' ? '已在箱内'
                        : bucket === 'conflict' ? '重名' : '跳过';
                  return (
                    <div key={key} className="rounded-md px-3 py-2 hover:bg-muted/50">
                      <label className="flex flex-wrap items-center gap-3 text-sm">
                        <input
                          type="checkbox"
                          className="h-4 w-4 shrink-0"
                          checked={state.selected.has(key)}
                          disabled={!collectable(item, ctx)}
                          onChange={() => toggle(item)}
                        />
                        <span className="font-medium">{item.relativePath}</span>
                        <span className="text-muted-foreground">
                          {toolDisplay.get(item.tool) ?? item.tool}
                        </span>
                        <span className="text-muted-foreground">
                          {CATEGORY_LABEL[item.category] ?? item.category}
                        </span>
                        <span className="ml-auto text-xs text-muted-foreground">{bucketLabel}</span>
                      </label>
                      {bucket === 'conflict' && (
                        <div className="pl-10 pt-2 space-y-2">
                          <p className="text-xs text-warning">
                            {decision?.reason ?? '名称相同但内容不同，需改名或跳过'}
                          </p>
                          {state.skippedConflicts.has(key) ? (
                            <p className="text-xs text-muted-foreground">已跳过</p>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                aria-label="新名称"
                                className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                                value={state.renames.get(key) ?? ''}
                                placeholder="输入新名称后勾选，或点「跳过」"
                                onChange={(event) => setRename(item, event.target.value)}
                              />
                              <Button variant="ghost" size="sm" onClick={() => skipConflict(item)}>
                                跳过
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                      {bucket !== 'conflict' && decision?.reason !== undefined && (
                        <p className="pl-10 text-xs text-muted-foreground">{decision.reason}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {anySelected && (
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={startScan}>
                  <RotateCcw className="h-4 w-4 mr-1" />
                  重新盘点
                </Button>
                <Button onClick={execute}>收进资产箱</Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {state.phase === 'done' && state.result && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">收进完成</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              {state.result.items.map((item, index) => (
                <div
                  key={`${item.hubTargetPath}-${index}`}
                  className="flex flex-wrap items-center gap-3 rounded-md px-3 py-2 text-sm"
                >
                  <span className="font-medium">{item.hubTargetPath}</span>
                  <span className="text-xs text-muted-foreground">{STATUS_LABEL[item.status]}</span>
                  {item.message !== undefined && (
                    <span className="text-xs text-destructive">{item.message}</span>
                  )}
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              {state.result.errors > 0 && (
                <Button onClick={retryFailed}>重试失败项</Button>
              )}
              <Button variant="outline" onClick={startScan}>
                <RotateCcw className="h-4 w-4 mr-1" />
                重新盘点
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
