/**
 * 结果步右栏 · 同一份资产在多处维护（refine-intake-v2 T5，spec 01 Scenario 3 / 4）
 *
 * 内容一致的组默认折叠成一行（已自动合并，不再问人）；
 * 内容有差异的组逐行给出工具链与状态，点「查看详情」展开三档处理。
 * 差异逐行对照与合并草案在 T6 决策台里接入，本层只保留结论回显。
 */

import { useEffect, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { intakeAssetName } from '@/lib/asset-name';
import { ConflictDecision, type DecisionOutcome } from './ConflictDecision';
import type { ConflictChoice, ConflictGroup } from '@/lib/intake-plan';
import type { OnboardingInsightCopy, OnboardingInsightGroup } from '@/types/api';

/** 一次最多铺开几组差异，其余折叠成一行 */
const MAX_ROWS = 4;

/** 找最近一层可滚动祖先：定位重名组时用它补偿底部操作条占掉的高度 */
function findScrollParent(el: HTMLElement): HTMLElement | null {
  let node = el.parentElement;
  while (node !== null) {
    const overflowY = window.getComputedStyle(node).overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
    node = node.parentElement;
  }
  return null;
}

function Fold({
  label,
  open,
  onToggle,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  children?: JSX.Element;
}): JSX.Element {
  return (
    <div className="border-t border-border/60">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-12 text-muted-foreground transition-colors hover:text-foreground"
      >
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="shrink-0 text-12">{open ? '收起' : '展开'}</span>
        <ChevronDown
          className={cn('h-3.5 w-3.5 shrink-0 transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>
      {open && children !== undefined && <div className="px-4 pb-3">{children}</div>}
    </div>
  );
}

export function MultiCopyList({
  groups,
  consistentGroups,
  coverage,
  mismatchedCount,
  alreadyByTool,
  choices,
  kept,
  drafts,
  copiesFor,
  displayNameOf,
  focusKey,
  bulkSkippedCount = 0,
  onSkipAll,
  onUndoSkipAll,
  onDecide,
  onReset,
}: {
  /** 内容有差异、需要人决定的重名组 */
  groups: ConflictGroup[];
  /** 内容一致、已自动合并的重名组 */
  consistentGroups: ConflictGroup[];
  /** 只在部分工具里存在的组（只计数，不在本卡展开） */
  coverage: OnboardingInsightGroup[];
  mismatchedCount: number;
  alreadyByTool: Array<{ tool: string; count: number }>;
  choices: Map<string, ConflictChoice>;
  kept: Map<string, string>;
  /** 已确认的合并草案：groupKey -> 内容 */
  drafts: Map<string, string>;
  copiesFor: (group: ConflictGroup) => OnboardingInsightCopy[] | undefined;
  displayNameOf: (tool: string) => string;
  /** 由「先处理 N 组重名」「回去先处理」触发：展开并滚到该组 */
  focusKey: string | null;
  /** 「全部跳过」一次性跳过的组数（>0 时显示可撤销提示） */
  bulkSkippedCount?: number;
  onSkipAll?: () => void;
  onUndoSkipAll?: () => void;
  onDecide: (group: ConflictGroup, outcome: DecisionOutcome) => void;
  onReset: (group: ConflictGroup) => void;
}): JSX.Element {
  const [openKeys, setOpenKeys] = useState<string[]>([]);
  const [showConsistent, setShowConsistent] = useState(false);
  const [showRest, setShowRest] = useState(false);
  const [showInbox, setShowInbox] = useState(false);
  /** 刚被「先处理 N 组重名」定位到的组：短暂高亮，否则用户看不出页面发生了变化 */
  const [flashKey, setFlashKey] = useState<string | null>(null);

  useEffect(() => {
    if (focusKey === null) return;
    setOpenKeys((keys) => (keys.includes(focusKey) ? keys : [...keys, focusKey]));
    setFlashKey(focusKey);
    let innerRaf = 0;
    let adjustTimer = 0;
    // 等展开后的布局完成再滚动：否则按折叠高度算位置，展开后底部会被操作条盖住
    const raf = window.requestAnimationFrame(() => {
      innerRaf = window.requestAnimationFrame(() => {
        const el = document.getElementById(`intake-group-${focusKey}`);
        if (el === null || typeof el.scrollIntoView !== 'function') return;
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        // 整组比可视区还高时，再把底部往上顶到操作条之上，保证决策区不被压住
        adjustTimer = window.setTimeout(() => {
          const bar = document.querySelector('[data-testid="intake-action-bar"]');
          const limit = (bar?.getBoundingClientRect().top ?? window.innerHeight) - 12;
          const bottom = el.getBoundingClientRect().bottom;
          if (bottom <= limit) return;
          const scroller = findScrollParent(el);
          if (scroller !== null) scroller.scrollTop += bottom - limit;
          else window.scrollBy(0, bottom - limit);
        }, 480);
      });
    });
    const timer = window.setTimeout(() => {
      setFlashKey((current) => (current === focusKey ? null : current));
    }, 1800);
    return () => {
      window.cancelAnimationFrame(raf);
      window.cancelAnimationFrame(innerRaf);
      window.clearTimeout(adjustTimer);
      window.clearTimeout(timer);
    };
  }, [focusKey]);

  const toggle = (key: string): void => {
    setOpenKeys((keys) => (keys.includes(key) ? keys.filter((entry) => entry !== key) : [...keys, key]));
  };

  const focusIndex =
    focusKey === null ? -1 : groups.findIndex((group) => group.key === focusKey);
  const visibleEnd = Math.max(MAX_ROWS, focusIndex + 1);
  const visible = groups.slice(0, visibleEnd);
  const rest = groups.slice(visibleEnd);
  const inboxCount = alreadyByTool.reduce((sum, entry) => sum + entry.count, 0);
  const totalGroups = groups.length + consistentGroups.length;
  const pendingCount = groups.filter((group) => !choices.has(group.key)).length;
  /** 对齐定稿原型：普通文件保留扩展名，UUID 记忆类用可读名 */
  const nameOf = (group: ConflictGroup): string =>
    intakeAssetName(group.key, group.versions[0]?.item.tool ?? '', group.category).title;

  const verdictText = (group: ConflictGroup): string => {
    const choice = choices.get(group.key);
    if (choice === 'keep') {
      const key = kept.get(group.key);
      const keptTool = group.versions.find((row) => row.key === key)?.item.tool;
      return `已保留 ${keptTool === undefined ? '' : displayNameOf(keptTool)}（覆盖箱内同名，旧版已存快照）`;
    }
    if (choice === 'merge') {
      return drafts.has(group.key)
        ? '已合并：草案已确认，写入 1 项 · 旧版已存快照'
        : '已合并：本次为程序合并，写入 1 项 · 旧版已存快照';
    }
    if (choice === 'both') return '两版都留：已分别改名，各自收进一份，旧版不做覆盖';
    return '本次跳过';
  };

  const decide = (group: ConflictGroup, outcome: DecisionOutcome): void => {
    onDecide(group, outcome);
    setOpenKeys((keys) => keys.filter((key) => key !== group.key));
  };

  return (
    <div className="overflow-hidden rounded-lg border bg-card" data-testid="multi-copy">
      <div className="border-b px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-14 font-semibold">同一份资产在多处维护</h3>
          <div className="flex items-center gap-2">
            {pendingCount > 0 && onSkipAll !== undefined && (
              <Button size="sm" variant="outline" onClick={onSkipAll}>
                全部跳过
              </Button>
            )}
            <span className="rounded-full bg-muted px-2 py-0.5 text-12 tabular-nums text-muted-foreground">
              {totalGroups} 组
            </span>
          </div>
        </div>
        <p className="mt-1.5 text-12 leading-relaxed text-muted-foreground">
          内容一旦分叉，各工具行为会不一致，改哪份都可能丢改动。
        </p>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
          {[
            { label: '内容已分叉', count: mismatchedCount, dot: 'bg-warning' },
            { label: '内容一致', count: consistentGroups.length, dot: 'bg-primary/60' },
            { label: '仅部分工具', count: coverage.length, dot: 'bg-muted-foreground/50' },
          ].map((entry) => (
            <span key={entry.label} className="inline-flex items-center gap-1.5 text-12">
              <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', entry.dot)} />
              <span className="text-muted-foreground">{entry.label}</span>
              <span className="font-semibold tabular-nums text-foreground">{entry.count}</span>
            </span>
          ))}
        </div>
        {bulkSkippedCount > 0 && onUndoSkipAll !== undefined && (
          <button
            type="button"
            aria-label="重新决定全部跳过的组"
            onClick={onUndoSkipAll}
            className="mt-3 rounded-md bg-warning-soft px-3 py-1.5 text-12 text-warning underline-offset-4 hover:underline"
          >
            已跳过 {bulkSkippedCount} 组，可重新决定
          </button>
        )}
      </div>

      {consistentGroups.length > 0 && (
        <Fold
          label={`${consistentGroups.length} 组内容一致，箱内已有一份，不重复写入`}
          open={showConsistent}
          onToggle={() => setShowConsistent((value) => !value)}
        >
          <ul className="space-y-1">
            {consistentGroups.map((group) => (
              <li key={group.key} className="flex flex-wrap gap-x-2 text-12 text-muted-foreground">
                <span className="text-foreground">{nameOf(group)}</span>
                <span>{group.versions.map((row) => displayNameOf(row.item.tool)).join(' · ')}</span>
              </li>
            ))}
          </ul>
        </Fold>
      )}

      {visible.length > 0 && (
        <div>
          {visible.map((group) => {
            const open = openKeys.includes(group.key);
            const choice = choices.get(group.key);
            const display = intakeAssetName(
              group.key,
              group.versions[0]?.item.tool ?? '',
              group.category,
            );
            return (
              <div
                key={group.key}
                id={`intake-group-${group.key}`}
                data-focused={flashKey === group.key ? 'true' : undefined}
                className={cn(
                  'scroll-mt-4 border-t border-border/60 transition-shadow',
                  flashKey === group.key &&
                    'border-primary bg-primary/[0.06] ring-2 ring-primary/50',
                )}
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5">
                  <span className="text-13 font-medium text-foreground">{display.title}</span>
                  <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning">
                    有差异 · {group.versions.length} 版
                  </span>
                  {choice === undefined && (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                      待你决定
                    </span>
                  )}
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => toggle(group.key)}
                    className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-12 text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {open ? '收起' : '查看详情'}
                  </button>
                </div>
                <p className="flex flex-wrap items-center gap-x-2 px-4 pb-2 text-12 text-muted-foreground">
                  <span>{group.versions.map((row) => displayNameOf(row.item.tool)).join(' · ')}</span>
                  <span className="truncate font-mono text-[11px]">{group.key}</span>
                </p>

                {choice !== undefined && (
                  <div className="flex flex-wrap items-center gap-2 px-4 pb-2.5 text-12">
                    <Check className="h-3.5 w-3.5 text-success" strokeWidth={3} aria-hidden="true" />
                    <span className="text-foreground">{verdictText(group)}</span>
                    <button
                      type="button"
                      className="ml-auto text-12 text-muted-foreground underline underline-offset-4 hover:text-foreground"
                      onClick={() => onReset(group)}
                    >
                      重新决定
                    </button>
                  </div>
                )}

                {open && (
                  <ConflictDecision
                    group={group}
                    displayNameOf={displayNameOf}
                    copies={copiesFor(group)}
                    choice={choice}
                    keptKey={kept.get(group.key)}
                    draft={drafts.get(group.key)}
                    onDecide={(outcome) => decide(group, outcome)}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {rest.length > 0 && (
        <Fold
          label={`其余 ${rest.length} 组未展开，可在资产库中查看`}
          open={showRest}
          onToggle={() => setShowRest((value) => !value)}
        >
          <ul className="space-y-1">
            {rest.map((group) => (
              <li key={group.key} className="flex flex-wrap gap-x-2 text-12 text-muted-foreground">
                <span className="text-foreground">{nameOf(group)}</span>
                <span>{group.versions.map((row) => displayNameOf(row.item.tool)).join(' · ')}</span>
              </li>
            ))}
          </ul>
        </Fold>
      )}

      {inboxCount > 0 && (
        <Fold
          label={`${inboxCount} 项已在箱内（点击查看）`}
          open={showInbox}
          onToggle={() => setShowInbox((value) => !value)}
        >
          <ul className="space-y-1">
            {alreadyByTool.map((entry) => (
              <li key={entry.tool} className="flex flex-wrap gap-x-2 text-12 text-muted-foreground">
                <span className="text-foreground">{displayNameOf(entry.tool)}</span>
                <span>{entry.count} 项 · 内容未变化</span>
              </li>
            ))}
          </ul>
        </Fold>
      )}

      {groups.length === 0 && consistentGroups.length === 0 && (
        <p className="flex items-center gap-2.5 border-t border-border/60 px-5 py-6 text-13 text-muted-foreground">
          <Check className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          各工具里没有同名资产，不需要合并或多处对照。
        </p>
      )}
    </div>
  );
}
