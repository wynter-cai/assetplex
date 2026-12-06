/**
 * 收纳「决定」步骤的重名组卡（refine-ux-p0-p2 T1）
 *
 * 一组 = 同一目标路径的多份版本。三个动作：
 * - 保留某版：显式选一版写入箱内（覆盖同名），其余版本记为历史
 * - 两版都留：每版加工具后缀重命名收进，不覆盖
 * - 跳过这组：本次都不收
 */

import { cn } from '@/lib/utils';
import type { ConflictChoice, ConflictGroup, ItemRow } from '@/lib/intake-plan';

export function ConflictGroupCard({
  group,
  displayNameOf,
  choice,
  keptKey,
  onKeep,
  onBoth,
  onSkip,
}: {
  group: ConflictGroup;
  displayNameOf: (tool: string) => string;
  choice?: ConflictChoice;
  keptKey?: string;
  onKeep: (row: ItemRow) => void;
  onBoth: () => void;
  onSkip: () => void;
}): JSX.Element {
  const resolved = choice !== undefined;
  const keptName =
    keptKey !== undefined
      ? displayNameOf(group.versions.find((row) => row.key === keptKey)?.item.tool ?? '')
      : '';

  return (
    <div className={cn('rounded-lg border border-border', resolved && 'bg-muted/30')}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
        <span className="text-sm font-medium">{group.name}</span>
        <span className="rounded-full bg-warning/10 px-2 py-0.5 text-xs text-warning">
          {group.versions.length > 1
            ? `${group.versions.length} 个工具各有一版`
            : '箱内已有同名版本'}
        </span>
        {resolved && (
          <span className="ml-auto text-xs text-muted-foreground">
            {choice === 'keep'
              ? `已保留 ${keptName} 版，其余版本记为历史`
              : choice === 'both'
                ? '两版都留：已加工具后缀，不会覆盖'
                : '已跳过这组'}
          </span>
        )}
      </div>

      {!resolved && (
        <div className="space-y-2 px-4 pb-3">
          <div className="flex flex-wrap gap-2">
            {group.versions.map((row) => (
              <button
                key={row.key}
                type="button"
                className="h-8 rounded-md border border-input bg-background px-2 text-xs hover:bg-muted"
                onClick={() => onKeep(row)}
              >
                保留 {displayNameOf(row.item.tool)} 版
              </button>
            ))}
            <button
              type="button"
              className="h-8 rounded-md border border-input bg-background px-2 text-xs hover:bg-muted"
              onClick={onBoth}
            >
              两版都留（重命名）
            </button>
            <button
              type="button"
              className="h-8 rounded-md px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={onSkip}
            >
              跳过这组
            </button>
          </div>
          <ul className="space-y-0.5 text-xs text-muted-foreground">
            {group.versions.map((row) => (
              <li key={row.key}>
                {displayNameOf(row.item.tool)} · {row.item.relativePath}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
