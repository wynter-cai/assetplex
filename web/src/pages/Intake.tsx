/**
 * 资产收纳页（refine-ux-p0-p2 T1，spec 01）
 *
 * 四步引导流：盘点 → 决定 → 收进 → 完成。
 * 只有「收进」动作调用写接口；决定步骤按工具分组，只展开需要决策的子集。
 * 重名按目标路径聚组，支持保留某版 / 两版都留（加后缀）/ 跳过整组。
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, RotateCcw } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StepIndicator } from '@/components/common/StepIndicator';
import { ToolGroupCard } from '@/components/intake/ToolGroupCard';
import { ConflictGroupCard } from '@/components/intake/ConflictGroupCard';
import { api } from '@/lib/api';
import {
  bucketFor,
  buildImportItems,
  decisionContext,
  decisionKey,
  groupByTool,
  groupConflicts,
  itemKey,
  planFor,
  toRows,
  type ConflictGroup,
  type IntakeContext,
  type ItemRow,
} from '@/lib/intake-plan';
import type {
  DiscoveredCategory,
  ImportItem,
  ImportResult,
  IntakeDecision,
  ToolInventory,
} from '@/types/api';

type Phase = 'idle' | 'scanning' | 'decide' | 'collecting' | 'done' | 'error';

interface IntakeState {
  phase: Phase;
  inventories: ToolInventory[];
  decisions: IntakeDecision[];
  selected: Set<string>;
  skipped: Set<string>;
  choices: Map<string, 'keep' | 'both' | 'skip'>;
  kept: Map<string, string>;
  result: ImportResult | null;
  attempted: ImportItem[];
  error: string;
}

const CATEGORY_LABEL: Record<DiscoveredCategory, string> = {
  identity: '身份',
  skill: '技能',
  rule: '规则',
  mcp: 'MCP',
  agent: '子代理',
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

function initialState(): IntakeState {
  return {
    phase: 'idle',
    inventories: [],
    decisions: [],
    selected: new Set<string>(),
    skipped: new Set<string>(),
    choices: new Map<string, 'keep' | 'both' | 'skip'>(),
    kept: new Map<string, string>(),
    result: null,
    attempted: [],
    error: '',
  };
}

function contextOf(state: IntakeState): IntakeContext {
  const base = decisionContext(state.decisions);
  return { ...base, skipped: state.skipped, choices: state.choices, kept: state.kept };
}

function stepOf(phase: Phase): number {
  if (phase === 'decide') return 2;
  if (phase === 'collecting') return 3;
  if (phase === 'done') return 4;
  return 1;
}

function tally(items: ImportResult['items']): Omit<ImportResult, 'items'> {
  const count = (status: ImportResult['items'][number]['status']): number =>
    items.filter((item) => item.status === status).length;
  const errors = count('error');
  return {
    success: errors === 0,
    created: count('created'),
    merged: count('merged'),
    overwritten: count('overwritten'),
    skipped: count('skipped'),
    errors,
  };
}

export default function Intake(): JSX.Element {
  const [state, setState] = useState<IntakeState>(initialState);
  const navigate = useNavigate();

  const ctx = contextOf(state);
  const allItems = state.inventories.filter((tool) => tool.installed).flatMap((tool) => tool.items);
  const rows = toRows(allItems, ctx);
  const tools = groupByTool(rows);
  const conflicts = groupConflicts(rows);
  const collectCount = rows.filter((row) => row.bucket === 'collect').length;
  const alreadyCount = rows.filter((row) => row.bucket === 'already').length;
  const selectedCount = allItems.filter(
    (item) => state.selected.has(itemKey(item)) && planFor(item, ctx).collect,
  ).length;
  const pendingConflicts = conflicts.filter((group) => !state.choices.has(group.key)).length;

  const displayNameOf = (tool: string): string =>
    state.inventories.find((inventory) => inventory.toolName === tool)?.displayName ?? tool;

  const startScan = async (): Promise<void> => {
    setState({ ...initialState(), phase: 'scanning' });
    try {
      const data = await api.scanToolsWithInsights();
      const inventories = data.inventories ?? [];
      const decisions = data.insights?.intakeDecisions ?? [];
      const items = inventories.filter((tool) => tool.installed).flatMap((tool) => tool.items);
      const nextCtx = decisionContext(decisions);
      const selected = new Set(
        items.filter((item) => bucketFor(item, nextCtx) === 'collect').map(itemKey),
      );
      setState({ ...initialState(), phase: 'decide', inventories, decisions, selected });
    } catch (err) {
      setState({
        ...initialState(),
        phase: 'error',
        error: err instanceof Error ? err.message : '盘点失败',
      });
    }
  };

  const toggle = (row: ItemRow): void => {
    if (!planFor(row.item, ctx).collect) return;
    setState((prev) => {
      const selected = new Set(prev.selected);
      if (selected.has(row.key)) selected.delete(row.key);
      else selected.add(row.key);
      return { ...prev, selected };
    });
  };

  const resolve = (
    group: ConflictGroup,
    choice: 'keep' | 'both' | 'skip',
    keptKey?: string,
  ): void => {
    setState((prev) => {
      const choices = new Map(prev.choices);
      choices.set(group.key, choice);
      const kept = new Map(prev.kept);
      const selected = new Set(prev.selected);
      group.versions.forEach((row) => selected.delete(row.key));
      if (choice === 'keep' && keptKey !== undefined) {
        kept.set(group.key, keptKey);
        selected.add(keptKey);
      }
      if (choice === 'both') group.versions.forEach((row) => selected.add(row.key));
      return { ...prev, choices, kept, selected };
    });
  };

  const skipAll = (): void => {
    setState((prev) => {
      const choices = new Map(prev.choices);
      const selected = new Set(prev.selected);
      for (const group of conflicts) {
        if (choices.has(group.key)) continue;
        choices.set(group.key, 'skip');
        group.versions.forEach((row) => selected.delete(row.key));
      }
      return { ...prev, choices, selected };
    });
  };

  const execute = async (): Promise<void> => {
    const items = buildImportItems(allItems, ctx, state.selected);
    if (items.length === 0) return;
    setState((prev) => ({ ...prev, phase: 'collecting', attempted: items }));
    try {
      const result = await api.executeImport(items);
      setState((prev) => ({ ...prev, phase: 'done', result }));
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
    const failed = new Set(
      state.result.items.filter((item) => item.status === 'error').map((item) => item.hubTargetPath),
    );
    const retryItems = state.attempted.filter((item) => failed.has(item.hubTargetPath));
    if (retryItems.length === 0) return;
    try {
      const result = await api.executeImport(retryItems);
      setState((prev) => {
        if (prev.result === null) return prev;
        const items = prev.result.items.map((item) => {
          if (item.status !== 'error') return item;
          return result.items.find((entry) => entry.hubTargetPath === item.hubTargetPath) ?? item;
        });
        return { ...prev, result: { ...tally(items), items } };
      });
    } catch (err) {
      setState((prev) => ({
        ...prev,
        phase: 'error',
        error: err instanceof Error ? err.message : '重试失败',
      }));
    }
  };

  const selectStep = (step: number): void => {
    if (state.phase === 'collecting') return;
    if (step >= stepOf(state.phase)) return;
    if (step === 1) setState(initialState());
    else if (step === 2) setState((prev) => ({ ...prev, phase: 'decide' }));
  };

  const result = state.result;
  const failures = result === null ? [] : result.items.filter((item) => item.status === 'error');
  const mergedGroups = Array.from(state.choices.values()).filter(
    (choice) => choice === 'keep' || choice === 'both',
  ).length;
  const newlyAdded =
    result === null ? 0 : result.created + result.merged + result.overwritten;
  const unresolvedGroups = conflicts.filter((group) => !state.choices.has(group.key));
  const visibleConflicts = [
    ...conflicts.filter((group) => state.choices.has(group.key)),
    ...unresolvedGroups.slice(0, 3),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="资产收纳"
        subtitle="按工具一步步收。大部分事已经替你做完了，只留下真正需要你决定的。"
      />
      <StepIndicator
        labels={['盘点', '决定', '收进', '完成']}
        current={stepOf(state.phase)}
        onSelect={selectStep}
      />

      {state.phase === 'idle' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">开始盘点</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              盘点只读，不会写入资产箱。扫描已安装工具中的身份、技能、规则与配置，确认后才落盘。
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
              <RotateCcw className="mr-1 h-4 w-4" />
              重新盘点
            </Button>
          </CardContent>
        </Card>
      )}

      {state.phase === 'decide' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">盘点结果</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <span>共发现 {allItems.length} 项</span>
              <span>待收进 {collectCount} 项</span>
              <span>重名 {conflicts.length} 组</span>
              <span>已在箱内 {alreadyCount} 项</span>
            </div>

            {collectCount === 0 && conflicts.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">
                <p>没有需要你决定的新资产</p>
                <Button className="mt-4" variant="outline" onClick={startScan}>
                  <RotateCcw className="mr-1 h-4 w-4" />
                  重新盘点
                </Button>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  {tools.map((group) => (
                    <ToolGroupCard
                      key={group.tool}
                      group={group}
                      displayName={displayNameOf(group.tool)}
                      selected={state.selected}
                      categoryLabel={(category) => CATEGORY_LABEL[category] ?? category}
                      reasonFor={(row) =>
                        ctx.decisions.get(decisionKey(row.item.tool, row.item.hubTargetPath))
                          ?.reason
                      }
                      onToggle={toggle}
                    />
                  ))}
                </div>

                {conflicts.length > 0 && (
                  <section className="space-y-3 pt-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">
                        {conflicts.length} 组重名，需要你选保留哪版
                      </h3>
                      <Button variant="outline" size="sm" onClick={skipAll}>
                        全部跳过
                      </Button>
                    </div>
                    {visibleConflicts.map((group) => (
                      <ConflictGroupCard
                        key={group.key}
                        group={group}
                        displayNameOf={displayNameOf}
                        choice={state.choices.get(group.key)}
                        keptKey={state.kept.get(group.key)}
                        onKeep={(row) => resolve(group, 'keep', row.key)}
                        onBoth={() => resolve(group, 'both')}
                        onSkip={() => resolve(group, 'skip')}
                      />
                    ))}
                    {unresolvedGroups.length > 3 && (
                      <p className="text-xs text-muted-foreground">
                        另有 {unresolvedGroups.length - 3} 组重名，处理完上面 3 组后自动展开
                      </p>
                    )}
                  </section>
                )}

                <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-3">
                  <span className="text-xs text-muted-foreground">
                    已选 {selectedCount} 项待收进
                    {pendingConflicts > 0 ? ` · ${pendingConflicts} 组重名待确认` : ''}
                  </span>
                  {selectedCount > 0 && (
                    <Button onClick={execute}>收进 {selectedCount} 项并继续</Button>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {state.phase === 'collecting' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              正在收进 {state.attempted.length} 项，原文件保留
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {Array.from(new Set(state.attempted.map((item) => item.tool))).map((tool) => (
              <div key={tool} className="flex items-center gap-3 rounded-md px-3 py-2 text-sm">
                <span className="font-medium">{displayNameOf(tool)}</span>
                <span className="text-xs text-muted-foreground">
                  {state.attempted.filter((item) => item.tool === tool).length} 项
                </span>
                <Loader2 className="ml-auto h-4 w-4 animate-spin text-muted-foreground" />
                <span className="text-xs text-muted-foreground">进行中</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {state.phase === 'done' && result !== null && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">收进完成</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: '本次新收进', value: newlyAdded },
                { label: '重名已合并', value: mergedGroups },
                { label: '重名留待以后', value: conflicts.length - mergedGroups },
                { label: '资产箱总数', value: alreadyCount + newlyAdded },
              ].map((stat) => (
                <div key={stat.label} className="rounded-md border border-border px-3 py-2">
                  <div className="text-lg font-semibold tabular-nums">{stat.value}</div>
                  <div className="text-xs text-muted-foreground">{stat.label}</div>
                </div>
              ))}
            </div>

            {failures.length > 0 && (
              <div className="space-y-2 rounded-md border border-destructive/30 p-3">
                <p className="text-sm text-destructive">
                  {failures.length} 项没成功，其余已收进
                </p>
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {failures.map((item) => (
                    <li key={`${item.tool}-${item.hubTargetPath}`}>
                      {item.hubTargetPath} · {STATUS_LABEL[item.status]}
                      {item.message !== undefined ? `：${item.message}` : ''}
                    </li>
                  ))}
                </ul>
                <Button size="sm" onClick={retryFailed}>
                  重试失败项
                </Button>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => navigate('/distribution')}>
                去分发
              </Button>
              <Button onClick={() => navigate('/assets?view=assembly')}>查看装配视图</Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
