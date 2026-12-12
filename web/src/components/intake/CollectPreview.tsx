/**
 * 结果步 · 收进清单（refine-intake-v2 T5 补丁，spec 01 Scenario 3.1）
 *
 * 只读：让用户看清这次到底要收哪些条目，但不提供勾选。
 * 要按条取舍，走资产库删除——收纳仍是最省事的「全部收进」。
 */

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { friendlyAssetName } from '@/lib/asset-name';
import type { ImportItem } from '@/types/api';

/** 与资产构成卡同一套类别口径（spec 01 Scenario 2），不另起名字 */
const CATEGORY_ORDER = ['identity', 'skill', 'memory', 'mcp', 'agent'] as const;
const CATEGORY_LABEL: Record<string, string> = {
  identity: '身份',
  skill: '技能',
  memory: '记忆',
  mcp: 'MCP 工具',
  agent: '子智能体',
  rule: '规则',
};
const labelOf = (code: string): string => CATEGORY_LABEL[code] ?? '其他';

export function CollectPreview({ items }: { items: ImportItem[] }): JSX.Element | null {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;

  const groups = new Map<string, ImportItem[]>();
  for (const item of items) {
    const key = item.category;
    const list = groups.get(key);
    if (list === undefined) groups.set(key, [item]);
    else list.push(item);
  }
  const ordered = [
    ...CATEGORY_ORDER.filter((code) => groups.has(code)),
    ...Array.from(groups.keys()).filter(
      (code) => !(CATEGORY_ORDER as readonly string[]).includes(code),
    ),
  ];

  return (
    <div className="rounded-lg border bg-card" data-testid="collect-preview">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-12 text-muted-foreground transition-colors hover:text-foreground"
      >
        <span className="min-w-0 flex-1 truncate">查看这次要收进的 {items.length} 项</span>
        <span className="shrink-0">{open ? '收起' : '展开'}</span>
        <ChevronDown
          className={cn('h-3.5 w-3.5 shrink-0 transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div className="space-y-3 border-t px-4 py-3">
          {ordered.map((code) => {
            const list = groups.get(code) ?? [];
            return (
              <div key={code}>
                <p className="text-12 font-medium text-foreground">
                  {labelOf(code)}
                  <span className="ml-1.5 font-normal text-muted-foreground">{list.length} 项</span>
                </p>
                <ul className="mt-1 space-y-0.5">
                  {list.map((item) => (
                    <li
                      key={`${item.tool}:${item.absolutePath}`}
                      className="flex flex-wrap items-baseline gap-x-2 text-[11px] text-muted-foreground"
                    >
                      <span className="text-12 text-foreground">
                        {friendlyAssetName(item.hubTargetPath, item.tool, item.category).title}
                      </span>
                      <span className="truncate font-mono">{item.hubTargetPath}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <p className="border-t pt-2 text-[11px] leading-relaxed text-muted-foreground">
            这份清单只读：要按条取舍，请收进后在资产库里删除；这里不提供逐条取消。
          </p>
        </div>
      )}
    </div>
  );
}
