/**
 * 分发同步页 · 单个工具的待同步条目（redesign-asset-lifecycle T13-2，spec H1 下半）
 *
 * 勾选框决定该工具是否进入本次同步；条目明细复用同步页的 ToolPlanDetail，
 * 保证同一动作在两处叫法与配色一致。skip 项属于「不用动」，不进待同步清单。
 */

import { Badge } from '@/components/ui/badge';
import { ToolPlanDetail } from '@/components/sync/ToolPlanDetail';
import { pendingItems, toolDisplayName } from '@/components/sync/sync-display';
import type { SyncPlan } from '@/types/api';

interface Props {
  plan: SyncPlan;
  checked: boolean;
  onToggle: () => void;
}

export function PendingPlan({ plan, checked, onToggle }: Props): JSX.Element {
  const items = pendingItems(plan);
  const name = toolDisplayName(plan.tool);
  return (
    <div className="space-y-1.5">
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="h-4 w-4 shrink-0 accent-primary"
          checked={checked}
          onChange={onToggle}
          aria-label={`${name} 本次同步`}
        />
        <span className="font-medium">{name}</span>
        <Badge variant="outline" className="px-1 py-0 text-xs">{items.length} 项</Badge>
      </label>
      <ToolPlanDetail plan={{ ...plan, items }} />
    </div>
  );
}
