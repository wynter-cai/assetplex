/**
 * 资产收纳页（redesign-asset-lifecycle T5，spec B1/B2/B5 前半）
 *
 * 三步状态机：开始盘点（含扫描进度）→ 结果与勾选 → 逐项结果。
 * 盘点只读、结果页零写入：只有点「收进资产箱」才调用写接口；
 * 状态只在内存，离开或刷新后需重新盘点。重复识别由 T6 补。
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
  ToolInventory,
} from '@/types/api';

type Phase = 'idle' | 'scanning' | 'result' | 'done' | 'error';

interface IntakeState {
  phase: Phase;
  inventories: ToolInventory[];
  selected: Set<string>;
  result: ImportResult | null;
  attempted: ImportItem[];
  error: string;
}

function initialState(): IntakeState {
  return {
    phase: 'idle',
    inventories: [],
    selected: new Set<string>(),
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

type Bucket = 'collect' | 'already' | 'skip';

function itemKey(item: DiscoveredItem): string {
  return `${item.tool}:${item.absolutePath}`;
}

function bucketOf(item: DiscoveredItem): Bucket {
  if (item.conflict === 'exists') return 'already';
  if (item.binary || item.conflict === 'differs') return 'skip';
  return 'collect';
}

export default function Intake(): JSX.Element {
  const [state, setState] = useState<IntakeState>(initialState);

  const allItems = state.inventories
    .filter((tool) => tool.installed)
    .flatMap((tool) => tool.items);
  const toolDisplay = new Map(
    state.inventories.map((tool) => [tool.toolName, tool.displayName]),
  );
  const collect = allItems.filter((item) => bucketOf(item) === 'collect');
  const already = allItems.filter((item) => bucketOf(item) === 'already');
  const skipped = allItems.filter((item) => bucketOf(item) === 'skip');

  const startScan = async (): Promise<void> => {
    setState({ ...initialState(), phase: 'scanning' });
    try {
      const data = await api.scanTools();
      const inventories = data.inventories ?? [];
      const items = inventories
        .filter((tool) => tool.installed)
        .flatMap((tool) => tool.items);
      setState({
        ...initialState(),
        phase: 'result',
        inventories,
        selected: new Set(items.filter((item) => bucketOf(item) === 'collect').map(itemKey)),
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
    if (bucketOf(item) !== 'collect') return;
    setState((prev) => {
      const next = new Set(prev.selected);
      const key = itemKey(item);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return { ...prev, selected: next };
    });
  };

  const execute = async (): Promise<void> => {
    const items: ImportItem[] = allItems
      .filter((item) => bucketOf(item) === 'collect' && state.selected.has(itemKey(item)))
      .map((item) => ({
        tool: item.tool,
        absolutePath: item.absolutePath,
        hubTargetPath: item.hubTargetPath,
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
              <span>跳过 {skipped.length} 项</span>
            </div>

            {collect.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <p>没有新的可收进项</p>
                <Button className="mt-4" variant="outline" onClick={startScan}>
                  <RotateCcw className="h-4 w-4 mr-1" />
                  重新盘点
                </Button>
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  {allItems.map((item) => {
                    const bucket = bucketOf(item);
                    const key = itemKey(item);
                    return (
                      <label
                        key={key}
                        className="flex flex-wrap items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-muted/50"
                      >
                        <input
                          type="checkbox"
                          className="h-4 w-4 shrink-0"
                          checked={bucket === 'collect' && state.selected.has(key)}
                          disabled={bucket !== 'collect'}
                          onChange={() => toggle(item)}
                        />
                        <span className="font-medium">{item.relativePath}</span>
                        <span className="text-muted-foreground">
                          {toolDisplay.get(item.tool) ?? item.tool}
                        </span>
                        <span className="text-muted-foreground">
                          {CATEGORY_LABEL[item.category] ?? item.category}
                        </span>
                        <span className="ml-auto text-xs text-muted-foreground">
                          {bucket === 'collect' ? '可收进' : bucket === 'already' ? '已在箱内' : '跳过'}
                        </span>
                      </label>
                    );
                  })}
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={startScan}>
                    <RotateCcw className="h-4 w-4 mr-1" />
                    重新盘点
                  </Button>
                  <Button onClick={execute} disabled={state.selected.size === 0}>
                    收进资产箱
                  </Button>
                </div>
              </>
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
            <div className="flex justify-end">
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
