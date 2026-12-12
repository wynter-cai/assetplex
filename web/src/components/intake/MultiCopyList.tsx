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
import { friendlyAssetName } from '@/lib/asset-name';
import type { ConflictChoice, ConflictGroup, ItemRow } from '@/lib/intake-plan';
import type { OnboardingInsightGroup } from '@/types/api';

/** 一次最多铺开几组差异，其余折叠成一行 */
const MAX_ROWS = 4;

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
  displayNameOf,
  focusKey,
  onKeep,
  onBoth,
  onSkip,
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
  displayNameOf: (tool: string) => string;
  /** 由「先处理 N 组重名」「回去先处理」触发：展开并滚到该组 */
  focusKey: string | null;
  onKeep: (group: ConflictGroup, row: ItemRow) => void;
  onBoth: (group: ConflictGroup) => void;
  onSkip: (group: ConflictGroup) => void;
  onReset: (group: ConflictGroup) => void;
}): JSX.Element {
  const [openKeys, setOpenKeys] = useState<string[]>([]);
  const [showConsistent, setShowConsistent] = useState(false);
  const [showRest, setShowRest] = useState(false);
  const [showInbox, setShowInbox] = useState(false);

  useEffect(() => {
    if (focusKey === null) return;
    setOpenKeys((keys) => (keys.includes(focusKey) ? keys : [...keys, focusKey]));
    document
      .getElementById(`intake-group-${focusKey}`)
      ?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [focusKey]);

  const toggle = (key: string): void => {
    setOpenKeys((keys) => (keys.includes(key) ? keys.filter((entry) => entry !== key) : [...keys, key]));
  };

  /** 工具显示名已带「版」时不重复叠加（TRAE 中国版 / WorkBuddy 版） */
  const keepLabel = (tool: string): string => {
    const name = displayNameOf(tool);
    return name.endsWith('版') ? `保留 ${name}` : `保留 ${name} 版`;
  };

  const visible = groups.slice(0, MAX_ROWS);
  const rest = groups.slice(MAX_ROWS);
  const inboxCount = alreadyByTool.reduce((sum, entry) => sum + entry.count, 0);
  const totalGroups = groups.length + consistentGroups.length;

  const verdictText = (group: ConflictGroup): string => {
    const choice = choices.get(group.key);
    if (choice === 'keep') {
      const key = kept.get(group.key);
      const keptTool = group.versions.find((row) => row.key === key)?.item.tool;
      return `已保留 ${keptTool === undefined ? '' : displayNameOf(keptTool)}（覆盖箱内同名，旧版已存快照）`;
    }
    if (choice === 'both') return '两版都留：已分别改名，各自收进一份，旧版不做覆盖';
    return '本次跳过';
  };

  return (
    <div className="overflow-hidden rounded-lg border bg-card" data-testid="multi-copy">
      <div className="border-b px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-14 font-semibold">同一份资产在多处维护</h3>
          <span className="rounded-full bg-muted px-2 py-0.5 text-12 tabular-nums text-muted-foreground">
            {totalGroups} 组
          </span>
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
      </div>

      {consistentGroups.length > 0 && (
        <Fold
          label={`${consistentGroups.length} 组内容一致，已自动合并（只留一份）`}
          open={showConsistent}
          onToggle={() => setShowConsistent((value) => !value)}
        >
          <ul className="space-y-1">
            {consistentGroups.map((group) => (
              <li key={group.key} className="flex flex-wrap gap-x-2 text-12 text-muted-foreground">
                <span className="text-foreground">
                  {friendlyAssetName(group.key, group.versions[0]?.item.tool ?? '', group.category).title}
                </span>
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
            const display = friendlyAssetName(
              group.key,
              group.versions[0]?.item.tool ?? '',
              group.category,
            );
            return (
              <div
                key={group.key}
                id={`intake-group-${group.key}`}
                className="border-t border-border/60"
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
                  <div className="space-y-2 px-4 pb-3">
                    <ul className="space-y-1">
                      {group.versions.map((row) => (
                        <li
                          key={row.key}
                          className="flex flex-wrap items-center gap-x-2 text-12 text-muted-foreground"
                        >
                          <span className="font-medium text-foreground">
                            {displayNameOf(row.item.tool)}
                          </span>
                          <span className="tabular-nums">{row.item.size} B</span>
                          <span className="truncate font-mono text-[11px]">
                            {row.item.relativePath}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap items-center gap-2">
                      {group.versions.map((row) => (
                        <Button
                          key={row.key}
                          size="sm"
                          variant="outline"
                          onClick={() => onKeep(group, row)}
                        >
                          {keepLabel(row.item.tool)}
                        </Button>
                      ))}
                      <Button size="sm" variant="outline" onClick={() => onBoth(group)}>
                        两版都留（改名后都收进来）
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => onSkip(group)}>
                        跳过这组
                      </Button>
                    </div>
                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                      保留某版会覆盖箱内同名文件，旧版先存一份快照，可在系统设置 → 版本与回退里找回。
                    </p>
                  </div>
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
                <span className="text-foreground">
                  {friendlyAssetName(group.key, group.versions[0]?.item.tool ?? '', group.category).title}
                </span>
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
