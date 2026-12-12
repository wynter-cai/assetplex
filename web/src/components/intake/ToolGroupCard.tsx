/**
 * 收纳「决定」步骤的工具分组卡（refine-ux-p0-p2 T1）
 *
 * 每组只展开最多 3 条待收进明细，其余折叠为一行；已在箱内整体折成一行，
 * 点开才列出文件名。全部已在箱内的工具只保留组头并标注「无需处理」。
 */

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { friendlyAssetName } from '@/lib/asset-name';
import type { ItemRow, ToolGroup } from '@/lib/intake-plan';
import type { DiscoveredCategory } from '@/types/api';

const PREVIEW_LIMIT = 3;

export function ToolGroupCard({
  group,
  displayName,
  selected,
  categoryLabel,
  reasonFor,
  onToggle,
}: {
  group: ToolGroup;
  displayName: string;
  selected: Set<string>;
  categoryLabel: (category: DiscoveredCategory) => string;
  reasonFor: (row: ItemRow) => string | undefined;
  onToggle: (row: ItemRow) => void;
}): JSX.Element {
  const [expanded, setExpanded] = useState(false);
  const [showAlready, setShowAlready] = useState(false);

  const collect = group.collect;
  const hiddenCount = Math.max(0, collect.length - PREVIEW_LIMIT);
  const visible = expanded ? collect : collect.slice(0, PREVIEW_LIMIT);
  const untouched = collect.length === 0;

  return (
    <div className="rounded-lg border border-border">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded bg-muted text-xs font-semibold text-muted-foreground">
          {displayName.slice(0, 1)}
        </span>
        <span className="text-sm font-medium">{displayName}</span>
        <span className="text-xs text-muted-foreground">
          {untouched
            ? `${group.already.length} 项全部已在箱内`
            : `${collect.length} 项待收进 · ${group.already.length} 项已在箱内`}
        </span>
        {untouched && (
          <span className="ml-auto rounded-full bg-success/10 px-2 py-0.5 text-xs text-success">
            无需处理
          </span>
        )}
      </div>

      {visible.length > 0 && (
        <div className="space-y-1 px-4 pb-2">
          {visible.map((row) => {
            const display = friendlyAssetName(row.item.hubTargetPath, row.item.tool, row.item.category);
            return (
            <label key={row.key} className="flex flex-wrap items-center gap-3 rounded-md px-1 py-1.5 text-sm hover:bg-muted/50">
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0"
                checked={selected.has(row.key)}
                onChange={() => onToggle(row)}
              />
              <span className="font-medium">{display.title}</span>
              <span className="text-xs text-muted-foreground">
                {categoryLabel(row.item.category)}
              </span>
              {display.originalName !== null && (
                <span className="w-full pl-7 font-mono text-[11px] text-muted-foreground select-text">
                  {display.originalName}
                </span>
              )}
              {reasonFor(row) !== undefined && (
                <span className="w-full pl-7 text-xs text-muted-foreground">{reasonFor(row)}</span>
              )}
            </label>
            );
          })}
        </div>
      )}

      {hiddenCount > 0 && !expanded && (
        <div className="flex items-center justify-between px-4 pb-2 text-xs text-muted-foreground">
          <span>还有 {hiddenCount} 项待收进，全部已勾选</span>
          <button type="button" className="text-primary" onClick={() => setExpanded(true)}>
            展开查看
          </button>
        </div>
      )}

      {group.already.length > 0 && (
        <div className="border-t border-border/60 px-4 py-2">
          <button
            type="button"
            className="flex w-full items-center gap-1 text-left text-xs text-muted-foreground"
            onClick={() => setShowAlready((value) => !value)}
          >
            {showAlready ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            {group.already.length} 项已在箱内（点击查看）
          </button>
          {showAlready && (
            <ul className={cn('mt-1 space-y-1 pl-4 text-xs text-muted-foreground')}>
              {group.already.map((row) => (
                <li key={row.key}>{row.item.relativePath}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
