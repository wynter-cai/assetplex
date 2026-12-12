/**
 * 结果步 · 资产构成卡（refine-intake-v2 T5，spec 01 Scenario 2）
 *
 * 六行固定顺序：身份 / 技能 / 记忆 / MCP 工具 / 子智能体 / 其他。
 * 为 0 也显示——用户需要知道这类资产本机没有；顺序不随数量变化，避免每次扫描都在跳。
 */

import {
  CATEGORY_ICONS,
  DEFAULT_CATEGORY_ICON,
} from '@/config/asset-categories';
import type { ToolInventory } from '@/types/api';

interface CompositionRow {
  code: string;
  label: string;
  icon: keyof typeof CATEGORY_ICONS | null;
}

/** 五个已知类别 + 兜底「其他」，顺序是产品口径，不按数量排 */
const ROWS: CompositionRow[] = [
  { code: 'identity', label: '身份', icon: 'identity' },
  { code: 'skill', label: '技能', icon: 'skill' },
  { code: 'memory', label: '记忆', icon: 'memory' },
  { code: 'mcp', label: 'MCP 工具', icon: 'mcp' },
  { code: 'agent', label: '子智能体', icon: 'agent' },
  { code: 'other', label: '其他', icon: null },
];

export function AssetCompositionCard({
  inventories,
}: {
  inventories: ToolInventory[];
}): JSX.Element {
  const installed = inventories.filter((tool) => tool.installed);
  const items = installed.flatMap((tool) => tool.items);
  const total = items.length;
  const byCategory = new Map<string, number>();
  for (const item of items) {
    byCategory.set(item.category, (byCategory.get(item.category) ?? 0) + 1);
  }
  const known = ROWS.filter((row) => row.code !== 'other').reduce(
    (sum, row) => sum + (byCategory.get(row.code) ?? 0),
    0,
  );

  return (
    <div className="rounded-lg border bg-card p-5" data-testid="asset-composition">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-14 font-semibold">资产构成</h3>
        <span className="text-12 text-muted-foreground">{installed.length} 个工具</span>
      </div>

      <p className="mt-4 flex items-baseline gap-2">
        <span className="text-[36px] font-semibold leading-none tracking-tight tabular-nums text-foreground">
          {total}
        </span>
        <span className="text-13 text-muted-foreground">个资产</span>
      </p>

      <ul className="mt-4 space-y-3">
        {ROWS.map((row) => {
          const count = row.code === 'other' ? total - known : (byCategory.get(row.code) ?? 0);
          const share = total > 0 ? Math.round((count / total) * 100) : 0;
          const Icon = row.icon === null ? DEFAULT_CATEGORY_ICON : CATEGORY_ICONS[row.icon];
          return (
            <li key={row.code} data-testid={`composition-${row.code}`}>
              <div className="flex items-center gap-2">
                <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-13 text-foreground">{row.label}</span>
                <span className="shrink-0 text-13 font-semibold tabular-nums text-foreground">
                  {count}
                  <span className="ml-0.5 text-12 font-normal text-muted-foreground">项</span>
                </span>
                <span className="w-9 shrink-0 text-right text-12 tabular-nums text-muted-foreground">
                  {share}%
                </span>
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary/70"
                  style={{ width: `${share}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
