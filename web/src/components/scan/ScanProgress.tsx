/**
 * 盘点进度（refine-intake-v2 T5，从新手引导 ScanScreen 抽出共用）
 *
 * 新手引导第 1 屏与资产收纳第 1 步共用同一张卡与同一条汇总，
 * 避免两处各写一套、字号与三态再漂。只读展示，不发起任何写入。
 */

import { Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ToolBadge } from '@/components/onboarding/onboarding-visual';
import type { OnboardingToolSummary, ToolInventory } from '@/types/api';

/** 单工具盘点行：未返回时显示读取中；返回后显示真实数量，缺失即读取失败 */
function ToolScanRow({
  tool,
  inventories,
}: {
  tool: OnboardingToolSummary;
  inventories: ToolInventory[] | null;
}): JSX.Element {
  const inventory = inventories?.find((entry) => entry.toolName === tool.toolId);
  const failed = inventories !== null && tool.installed && inventory === undefined;
  let status: JSX.Element;
  if (!tool.installed) {
    status = (
      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-12 text-muted-foreground">
        未安装
      </span>
    );
  } else if (inventories === null) {
    status = (
      <span className="flex shrink-0 items-center gap-1.5 text-12 text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
        正在读取
      </span>
    );
  } else if (failed) {
    status = <span className="shrink-0 text-12 font-medium text-warning">读取失败</span>;
  } else {
    status = (
      <span className="flex shrink-0 items-center gap-2">
        <span
          className="text-14 font-semibold tabular-nums text-foreground"
          data-testid={`scan-count-${tool.toolId}`}
        >
          {inventory?.items.length ?? 0}
          <span className="ml-1 text-12 font-normal text-muted-foreground">个资产</span>
        </span>
        <Check className="h-3.5 w-3.5 text-success" strokeWidth={3} aria-hidden="true" />
      </span>
    );
  }

  return (
    <li className="flex items-center gap-3.5 px-4 py-3">
      <ToolBadge toolId={tool.toolId} name={tool.displayName} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-13 font-medium leading-snug text-foreground">
          {tool.displayName}
        </p>
        <p className="mt-0.5 truncate font-mono text-[11px] leading-4 text-muted-foreground/80">
          {tool.configDir}
          {!tool.installed ? ' · 未检测到配置目录' : ''}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-3">{status}</div>
    </li>
  );
}

export function ScanProgressCard({
  tools,
  inventories,
  className,
}: {
  tools: OnboardingToolSummary[];
  /** null = 仍在读取 */
  inventories: ToolInventory[] | null;
  className?: string;
}): JSX.Element {
  return (
    <div className={cn('overflow-hidden rounded-lg border bg-card', className)}>
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <p className="text-12 font-medium text-muted-foreground">配置目录</p>
        {inventories === null ? (
          <span className="flex items-center gap-1.5 text-12 font-medium text-primary">
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            读取中
          </span>
        ) : (
          <span className="flex items-center gap-1.5 text-12 font-medium text-success">
            <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
            读取完成
          </span>
        )}
      </div>

      {inventories === null && (
        <div aria-hidden="true" className="h-0.5 w-full overflow-hidden bg-primary/10">
          <div className="h-full w-1/3 animate-pulse rounded-full bg-primary/60" />
        </div>
      )}

      {tools.length > 0 ? (
        <ul className="divide-y divide-border/70">
          {tools.map((tool) => (
            <ToolScanRow key={tool.toolId} tool={tool} inventories={inventories} />
          ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-center text-12 text-muted-foreground">
          未检测到任何工具适配器
        </p>
      )}
    </div>
  );
}

/** 汇总条：大数字 + 来自几个已安装工具 · 几个类别（全部来自真实扫描） */
export function ScanSummaryBar({
  inventories,
  className,
}: {
  inventories: ToolInventory[];
  className?: string;
}): JSX.Element {
  const installed = inventories.filter((tool) => tool.installed);
  const total = installed.reduce((sum, tool) => sum + tool.items.length, 0);
  const categoryCount = new Set(installed.flatMap((tool) => tool.items.map((item) => item.category)))
    .size;

  return (
    <div
      className={cn(
        'flex flex-wrap items-end gap-x-5 gap-y-2 rounded-lg border bg-card px-5 py-4',
        className,
      )}
      data-testid="scan-total"
      aria-live="polite"
    >
      <p className="flex items-baseline gap-2">
        <span className="text-[36px] font-semibold leading-none tracking-tight tabular-nums text-foreground">
          {total}
        </span>
        <span className="text-13 text-muted-foreground">个资产</span>
      </p>
      <p className="pb-0.5 text-12 text-muted-foreground">
        来自 {installed.length} 个已安装工具
        {categoryCount > 0 ? ` · ${categoryCount} 个类别` : ''}
      </p>
    </div>
  );
}
