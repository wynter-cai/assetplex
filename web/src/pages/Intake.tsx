/**
 * 资产收纳页（refine-intake-v2 T5，spec 01）
 *
 * 四步：盘点 → 结果 → 收纳 → 完成。进入即只读盘点；只有第 3 步的主行动会写盘。
 * 任何状态下底部都有可点的前进行动（有可收进 / 先处理重名 / 重新盘点），不留死路。
 */

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/badge';
import { StepIndicator } from '@/components/common/StepIndicator';
import { IntakeScanStep } from '@/components/intake/IntakeScanStep';
import { IntakeResultStep } from '@/components/intake/IntakeResultStep';
import { IntakeCollectStep } from '@/components/intake/IntakeCollectStep';
import { IntakeDoneStep } from '@/components/intake/IntakeDoneStep';
import { IntakeActionBar } from '@/components/intake/IntakeActionBar';
import { PendingConflictDialog } from '@/components/intake/PendingConflictDialog';
import type { DecisionOutcome } from '@/components/intake/ConflictDecision';
import { api } from '@/lib/api';
import { intakeAssetName } from '@/lib/asset-name';
import {
  bucketFor,
  buildImportItems,
  consistentGroupKeys,
  decisionContext,
  groupConflicts,
  itemKey,
  planFor,
  toRows,
  type ConflictChoice,
  type ConflictGroup,
  type IntakeContext,
} from '@/lib/intake-plan';
import type {
  DiscoveredItem,
  ImportItem,
  ImportResult,
  IntakeDecision,
  OnboardingInsightCopy,
  OnboardingInsights,
  OnboardingToolSummary,
  ToolInventory,
} from '@/types/api';

type Phase = 'scan' | 'result' | 'collect' | 'done';

interface IntakeState {
  phase: Phase;
  scanning: boolean;
  scanError: string;
  tools: OnboardingToolSummary[];
  inventories: ToolInventory[];
  insights: OnboardingInsights | undefined;
  decisions: IntakeDecision[];
  /** 内容一致、已自动合并的组（key = hubTargetPath） */
  autoMerged: Set<string>;
  selected: Set<string>;
  skipped: Set<string>;
  choices: Map<string, ConflictChoice>;
  kept: Map<string, string>;
  /** 两版都留的自定义文件名：itemKey -> hubTargetPath */
  renames: Map<string, string>;
  /** 已确认的合并草案：groupKey -> 内容 */
  drafts: Map<string, string>;
  writing: boolean;
  result: ImportResult | null;
  attempted: ImportItem[];
  importError: string;
  /** 用户选择「跳过这些，继续收进」时跳过的组数 */
  skippedGroups: number;
  /** 「全部跳过」一次性跳过的组（可一键恢复为待决定） */
  bulkSkipped: string[];
  /** 需要展开并滚动到的重名组 */
  focusGroup: string | null;
  /** 走到过的最远步骤（步骤条回看用；重新盘点时归位到 1） */
  maxStep: number;
}

function emptyState(over: Partial<IntakeState> = {}): IntakeState {
  return {
    phase: 'scan',
    scanning: true,
    scanError: '',
    tools: [],
    inventories: [],
    insights: undefined,
    decisions: [],
    autoMerged: new Set<string>(),
    selected: new Set<string>(),
    skipped: new Set<string>(),
    choices: new Map<string, ConflictChoice>(),
    kept: new Map<string, string>(),
    renames: new Map<string, string>(),
    drafts: new Map<string, string>(),
    writing: false,
    result: null,
    attempted: [],
    importError: '',
    skippedGroups: 0,
    bulkSkipped: [],
    focusGroup: null,
    maxStep: 1,
    ...over,
  };
}

function stepOf(phase: Phase): number {
  if (phase === 'result') return 2;
  if (phase === 'collect') return 3;
  if (phase === 'done') return 4;
  return 1;
}

/** 重新汇总一次导入结果（重试失败项后也要保证四格数字自洽） */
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
  const [state, setState] = useState<IntakeState>(() => emptyState());
  const [dialogOpen, setDialogOpen] = useState(false);
  const navigate = useNavigate();

  const ctx: IntakeContext = useMemo(
    () => ({
      ...decisionContext(state.decisions),
      skipped: state.skipped,
      choices: state.choices,
      kept: state.kept,
      renames: state.renames,
      drafts: state.drafts,
    }),
    [state.decisions, state.skipped, state.choices, state.kept, state.renames, state.drafts],
  );

  const runScan = async (): Promise<void> => {
    setState((prev) => emptyState({ tools: prev.tools }));
    try {
      const data = await api.scanToolsWithInsights();
      const inventories = data.inventories ?? [];
      const insights = data.insights;
      const decisions = insights?.intakeDecisions ?? [];
      const items = inventories.filter((tool) => tool.installed).flatMap((tool) => tool.items);
      const baseCtx = decisionContext(decisions);
      const groups = groupConflicts(toRows(items, baseCtx));
      const consistent = consistentGroupKeys(groups, insights);

      const autoMerged = new Set<string>();
      const choices = new Map<string, ConflictChoice>();
      const kept = new Map<string, string>();
      for (const group of groups) {
        if (!consistent.has(group.key)) continue;
        autoMerged.add(group.key);
        choices.set(group.key, 'skip');
      }

      const selected = new Set(
        items.filter((item) => bucketFor(item, baseCtx) === 'collect').map(itemKey),
      );
      setState((prev) =>
        emptyState({
          tools: prev.tools,
          scanning: false,
          inventories,
          insights,
          decisions,
          autoMerged,
          choices,
          kept,
          selected,
        }),
      );
    } catch (err) {
      setState((prev) =>
        emptyState({
          tools: prev.tools,
          scanning: false,
          scanError: err instanceof Error ? err.message : '未知原因',
        }),
      );
    }
  };

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const onboarding = await api.getOnboardingState();
        if (alive) setState((prev) => ({ ...prev, tools: onboarding.tools }));
      } catch {
        // 工具清单拿不到也要能盘点：行内退化为按扫描结果展示
      }
      if (alive) void runScan();
    })();
    return () => {
      alive = false;
    };
    // 只在进入页面时跑一次；重新盘点由主按钮显式触发
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allItems: DiscoveredItem[] = state.inventories
    .filter((tool) => tool.installed)
    .flatMap((tool) => tool.items);
  const rows = toRows(allItems, ctx);
  const allGroups = groupConflicts(rows);
  const conflictGroups = allGroups.filter((group) => !state.autoMerged.has(group.key));
  const consistentGroups = allGroups.filter((group) => state.autoMerged.has(group.key));
  const pendingGroups = conflictGroups.filter((group) => !state.choices.has(group.key));
  const selectedCount = allItems.filter(
    (item) => state.selected.has(itemKey(item)) && planFor(item, ctx).collect,
  ).length;
  /** 只读清单与真正落盘共用同一份计划，避免「看的」和「写的」不一致 */
  const planned = buildImportItems(allItems, ctx, state.selected);
  const alreadyCount = rows.filter((row) => row.bucket === 'already').length;
  const installedCount = state.inventories.filter((tool) => tool.installed).length;
  const totalAssets = allItems.length;

  const alreadyByTool = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      if (row.bucket !== 'already') continue;
      counts.set(row.item.tool, (counts.get(row.item.tool) ?? 0) + 1);
    }
    return Array.from(counts, ([tool, count]) => ({ tool, count }));
  }, [rows]);

  const scanTools = useMemo<OnboardingToolSummary[]>(() => {
    if (state.tools.length > 0) return state.tools;
    return state.inventories.map((tool) => ({
      toolId: tool.toolName,
      displayName: tool.displayName,
      installed: tool.installed,
      configDir: tool.configDir,
    }));
  }, [state.tools, state.inventories]);

  const copiesFor = useMemo(() => {
    const map = new Map<string, OnboardingInsightCopy[]>();
    for (const group of state.insights?.duplicateGroups ?? []) {
      map.set(group.hubTargetPath, group.copies ?? []);
    }
    return (group: ConflictGroup): OnboardingInsightCopy[] | undefined => map.get(group.key);
  }, [state.insights]);

  const displayNameOf = (tool: string): string =>
    state.tools.find((entry) => entry.toolId === tool)?.displayName ??
    state.inventories.find((entry) => entry.toolName === tool)?.displayName ??
    tool;

  const decide = (group: ConflictGroup, outcome: DecisionOutcome): void => {
    setState((prev) => {
      const choices = new Map(prev.choices);
      choices.set(group.key, outcome.choice);
      const kept = new Map(prev.kept);
      const drafts = new Map(prev.drafts);
      const renames = new Map(prev.renames);
      const selected = new Set(prev.selected);
      group.versions.forEach((row) => selected.delete(row.key));

      if (outcome.choice === 'keep' || outcome.choice === 'merge') {
        if (outcome.keptKey !== undefined) {
          kept.set(group.key, outcome.keptKey);
          // 保留/合并后，留下的那一版必须进入待收进清单，否则流程走不进收纳步
          selected.add(outcome.keptKey);
        } else {
          kept.delete(group.key);
        }
      } else {
        kept.delete(group.key);
      }

      if (outcome.choice === 'merge') {
        // 未采纳草案时必须清空：落盘只走机械合并，不落 AI 内容
        if (outcome.mergeDraft !== undefined) drafts.set(group.key, outcome.mergeDraft);
        else drafts.delete(group.key);
      } else {
        drafts.delete(group.key);
      }

      if (outcome.choice === 'both') {
        for (const row of group.versions) {
          selected.add(row.key);
          const path = outcome.renames?.get(row.key);
          if (path !== undefined && path.trim() !== '') renames.set(row.key, path);
        }
      } else {
        group.versions.forEach((row) => renames.delete(row.key));
      }

      // 决定完成后撤掉「已定位到…」提示，否则会一直挂在操作条上
      return {
        ...prev,
        choices,
        kept,
        drafts,
        renames,
        selected,
        focusGroup: null,
        bulkSkipped: prev.bulkSkipped.filter((key) => key !== group.key),
      };
    });
  };

  /** 一键把所有未决组标记为跳过，并保留「可重新决定」入口 */
  const skipAllPending = (): void => {
    const keys = pendingGroups.map((group) => group.key);
    if (keys.length === 0) return;
    setState((prev) => {
      const choices = new Map(prev.choices);
      const selected = new Set(prev.selected);
      for (const group of conflictGroups) {
        if (choices.has(group.key)) continue;
        choices.set(group.key, 'skip');
        group.versions.forEach((row) => selected.delete(row.key));
      }
      return { ...prev, choices, selected, bulkSkipped: keys, focusGroup: null };
    });
  };

  const undoSkipAll = (): void => {
    setState((prev) => {
      const choices = new Map(prev.choices);
      prev.bulkSkipped.forEach((key) => choices.delete(key));
      return { ...prev, choices, bulkSkipped: [] };
    });
  };

  const resetGroup = (group: ConflictGroup): void => {
    setState((prev) => {
      const choices = new Map(prev.choices);
      choices.delete(group.key);
      const kept = new Map(prev.kept);
      kept.delete(group.key);
      const drafts = new Map(prev.drafts);
      drafts.delete(group.key);
      const renames = new Map(prev.renames);
      const selected = new Set(prev.selected);
      group.versions.forEach((row) => {
        selected.delete(row.key);
        renames.delete(row.key);
      });
      return { ...prev, choices, kept, drafts, renames, selected, bulkSkipped: prev.bulkSkipped.filter((key) => key !== group.key) };
    });
  };

  const execute = async (): Promise<void> => {
    const items = buildImportItems(allItems, ctx, state.selected);
    if (items.length === 0) return;
    setState((prev) => ({ ...prev, writing: true, attempted: items, importError: '' }));
    try {
      const result = await api.executeImport(items);
      setState((prev) => ({ ...prev, writing: false, result }));
    } catch (err) {
      setState((prev) => ({
        ...prev,
        writing: false,
        importError: err instanceof Error ? err.message : '收进失败',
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
        importError: err instanceof Error ? err.message : '重试失败',
      }));
    }
  };

  const enterCollect = (skippedGroups: number): void => {
    setState((prev) => ({ ...prev, phase: 'collect', skippedGroups, focusGroup: null }));
  };

  const primaryLabel = ((): string | null => {
    if (state.phase === 'scan') {
      if (state.scanning || state.scanError !== '') return null;
      return '查看盘点结果';
    }
    if (state.phase === 'result') {
      if (selectedCount > 0) return `全部收进资产库 · ${selectedCount} 项`;
      if (pendingGroups.length > 0) return `先处理 ${pendingGroups.length} 组重名`;
      return '重新盘点';
    }
    if (state.phase === 'collect') {
      if (state.writing) return '正在写入资产库…';
      if (state.result !== null) return '看结果';
      if (state.attempted.length === 0 && selectedCount === 0) return '去查看资产';
      return '全部收进';
    }
    return '去查看资产';
  })();

  const handlePrimary = (): void => {
    if (state.phase === 'scan') {
      setState((prev) => ({ ...prev, phase: 'result' }));
      return;
    }
    if (state.phase === 'result') {
      // 有未决重名就先弹提醒框（不在按钮上塞提醒）；没有才直接进收纳
      if (pendingGroups.length > 0) {
        setDialogOpen(true);
        return;
      }
      if (selectedCount > 0) {
        enterCollect(0);
        return;
      }
      void runScan();
      return;
    }
    if (state.phase === 'collect') {
      if (state.result === null && state.attempted.length === 0 && selectedCount === 0) {
        navigate('/assets');
        return;
      }
      if (state.result === null) {
        void execute();
        return;
      }
      setState((prev) => ({ ...prev, phase: 'done' }));
      return;
    }
    navigate('/assets');
  };

  const handleBack = (): void => {
    if (state.phase === 'result') setState((prev) => ({ ...prev, phase: 'scan', focusGroup: null }));
    else if (state.phase === 'collect') setState((prev) => ({ ...prev, phase: 'result' }));
    else if (state.phase === 'done') setState((prev) => ({ ...prev, phase: 'collect' }));
  };

  const selectStep = (step: number): void => {
    if (state.writing) return;
    if (step > state.maxStep || step === stepOf(state.phase)) return;
    if (step === 1) setState((prev) => ({ ...prev, phase: 'scan', focusGroup: null }));
    else if (step === 2) setState((prev) => ({ ...prev, phase: 'result' }));
    else if (step === 3) setState((prev) => ({ ...prev, phase: 'collect' }));
    else if (step === 4) setState((prev) => ({ ...prev, phase: 'done' }));
  };

  const status = ((): string => {
    if (state.phase === 'scan') {
      if (state.scanning) return '正在读取本机工具，不会改动任何文件';
      if (state.scanError !== '') return '读取失败，未产生任何写入';
      return `读取完成 · ${totalAssets} 个资产，来自 ${installedCount} 个已安装工具`;
    }
    if (state.phase === 'result') {
      // 刚点过「先处理 N 组重名」：明确告诉用户已经定位到哪一组，避免「点了没反应」的错觉
      const focused = conflictGroups.find((group) => group.key === state.focusGroup);
      if (focused !== undefined) {
        const name = intakeAssetName(
          focused.key,
          focused.versions[0]?.item.tool ?? '',
          focused.category,
        ).title;
        return `已定位到「${name}」，请在下方决定`;
      }
      if (selectedCount > 0) {
        return `已选 ${selectedCount} 项待收进 · ${pendingGroups.length} 组重名待决定`;
      }
      if (pendingGroups.length > 0) {
        return `没有可收进的新资产 · ${pendingGroups.length} 组重名待决定`;
      }
      return '没有需要你决定的新资产';
    }
    if (state.phase === 'collect') {
      if (state.writing) return '写入进行中，请稍候';
      if (state.result !== null) {
        return `写入完成：新增 ${state.result.created} · 合并 ${state.result.merged} · 跳过 ${state.result.skipped} · 失败 ${state.result.errors}`;
      }
      if (state.attempted.length === 0 && selectedCount === 0) {
        return '没有可收进的新资产，可直接去资产库查看';
      }
      return `${selectedCount} 项待写入，原文件保持不动`;
    }
    return '本次写入的条目可逐条回退';
  })();

  const result = state.result;
  const failures = result === null ? [] : result.items.filter((item) => item.status === 'error');
  const newlyAdded = result === null ? 0 : result.created + result.merged + result.overwritten;
  const decidedGroups = Array.from(state.choices.values()).filter(
    (choice) => choice === 'keep' || choice === 'both' || choice === 'merge',
  ).length;
  const doneStats = [
    { label: '本次新收进', value: newlyAdded },
    { label: '重名已合并', value: state.autoMerged.size + decidedGroups },
    { label: '重名留待以后', value: pendingGroups.length },
    { label: '资产箱总数', value: alreadyCount + newlyAdded },
  ];
  const focusKey = state.focusGroup;
  const step = stepOf(state.phase);
  const pendingNames = pendingGroups.map((group) =>
    intakeAssetName(group.key, group.versions[0]?.item.tool ?? '', group.category),
  );
  useEffect(() => {
    setState((prev) => (step > prev.maxStep ? { ...prev, maxStep: step } : prev));
  }, [step]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="资产收纳"
        subtitle={
          <span className="text-13">
            工具会换，资产不该跟着消失。收进本机一个独立文件夹，换工具、换电脑都带得走。
          </span>
        }
        actions={
          state.phase === 'result' && pendingGroups.length > 0 ? (
            <Badge variant="warning">{pendingGroups.length} 组待你决定</Badge>
          ) : undefined
        }
      />

      <StepIndicator
        labels={['盘点', '结果', '收纳', '完成']}
        current={step}
        maxReached={state.maxStep}
        onSelect={selectStep}
      />

      {state.phase === 'scan' && (
        <IntakeScanStep
          tools={scanTools}
          inventories={state.scanning || state.scanError !== '' ? null : state.inventories}
          error={state.scanError}
          onRetry={() => void runScan()}
        />
      )}

      {state.phase === 'result' && (
        <IntakeResultStep
          inventories={state.inventories}
          groups={conflictGroups}
          consistentGroups={consistentGroups}
          coverage={state.insights?.coverageGroups ?? []}
          mismatchedCount={Math.max(
            state.insights?.versionMismatchGroups.length ?? 0,
            conflictGroups.length,
          )}
          alreadyByTool={alreadyByTool}
          choices={state.choices}
          kept={state.kept}
          drafts={state.drafts}
          copiesFor={copiesFor}
          displayNameOf={displayNameOf}
          focusKey={focusKey}
          planned={planned}
          bulkSkippedCount={state.bulkSkipped.length}
          onSkipAll={skipAllPending}
          onUndoSkipAll={undoSkipAll}
          onDecide={decide}
          onReset={resetGroup}
        />
      )}

      {state.phase === 'collect' && (
        <>
          <IntakeCollectStep
            pendingCount={state.attempted.length > 0 ? state.attempted.length : selectedCount}
            writing={state.writing}
            result={result}
            skippedGroups={state.skippedGroups}
            failures={failures}
            onRetry={() => void retryFailed()}
          />
          {state.importError !== '' && (
            <p className="text-13 text-destructive" role="alert">
              写入失败：{state.importError}
            </p>
          )}
        </>
      )}

      {state.phase === 'done' && <IntakeDoneStep stats={doneStats} />}

      <IntakeActionBar
        step={step}
        status={status}
        primaryLabel={primaryLabel}
        onPrimary={handlePrimary}
        primaryDisabled={state.writing}
        waitText={
          state.phase === 'scan'
            ? state.scanning
              ? '读取完成后可继续'
              : '读取失败，请重新盘点'
            : undefined
        }
        onBack={handleBack}
        backDisabled={state.writing}
        backHint="写入进行中，请稍候"
        showSkipLink={state.phase === 'result'}
        onSkipToAssets={() => navigate('/assets')}
      />

      <PendingConflictDialog
        open={dialogOpen}
        names={pendingNames.map((entry) => entry.title)}
        details={pendingNames.map((entry) => entry.originalName)}
        nothingToCollect={selectedCount === 0}
        onFix={() => {
          setDialogOpen(false);
          setState((prev) => ({
            ...prev,
            phase: 'result',
            focusGroup: pendingGroups[0]?.key ?? null,
          }));
        }}
        onSkip={() => {
          setDialogOpen(false);
          enterCollect(pendingGroups.length);
        }}
        onCancel={() => setDialogOpen(false)}
      />
    </div>
  );
}
