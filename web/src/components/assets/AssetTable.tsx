import { Badge } from '@/components/ui/badge';
import { FUNCTION_LABELS } from '@/components/skills/skill-labels';
import { ORIGIN_LABELS } from './asset-list-model';
import type { AssetDiagnosisBadge, AssetDistributionSummary, AssetListItem } from '@/types/api';

interface AssetTableProps {
  items: readonly AssetListItem[];
  /** 类别声明源（label 优先），查不到回退代码 */
  categories: readonly { code: string; label: string }[];
  selectedId: string | null;
  onSelect: (item: AssetListItem) => void;
}

const COLUMNS = ['名称', '类别', '职能', '来源', '分发到', '更新时间', '诊断'] as const;

const DIAGNOSIS_VARIANT: Record<AssetDiagnosisBadge['state'], 'success' | 'destructive' | 'outline'> = {
  ok: 'success',
  issues: 'destructive',
  not_diagnosed: 'outline',
  unavailable: 'outline',
};

/** 更新时间：稳定到分钟，读不到时显示「—」 */
function formatModified(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 逐工具状态说明（钉在分布数字的 title 上，点开完整清单留给详情抽屉） */
function distributionTitle(distribution: AssetDistributionSummary): string {
  return distribution.tools
    .map((tool) => `${tool.toolName}：${tool.synced ? '已分发' : reasonLabel(tool.reason)}`)
    .join('\n');
}

function reasonLabel(reason: AssetDistributionSummary['tools'][number]['reason']): string {
  if (reason === 'not_selected') return '未选择';
  if (reason === 'unsupported') return '该工具不支持此类别';
  if (reason === 'failed') return '分发失败';
  return '未知';
}

export function AssetTable({ items, categories, selectedId, onSelect }: AssetTableProps): JSX.Element {
  return (
    <table aria-label="资产清单表格" className="w-full min-w-[760px] table-auto border-collapse text-sm">
      <thead>
        <tr className="border-b text-left text-xs text-muted-foreground">
          {COLUMNS.map((column) => (
            <th key={column} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          const categoryLabel =
            categories.find((category) => category.code === item.category)?.label ?? item.category;
          const functionLabel =
            item.category === 'skill' && item.functionCategory !== null
              ? FUNCTION_LABELS[item.functionCategory]
              : '—';
          const distribution = item.distribution;
          const selected = selectedId === item.id;
          return (
            <tr
              key={item.id}
              data-testid={`asset-row-${item.id}`}
              aria-label={`查看 ${item.name} 详情`}
              aria-selected={selected}
              tabIndex={0}
              onClick={() => onSelect(item)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelect(item);
                }
              }}
              className={`cursor-pointer border-b transition-colors hover:bg-accent/40 ${
                selected ? 'bg-accent/60' : ''
              }`}
            >
              <td className="max-w-[240px] truncate px-3 py-2 font-medium">{item.name}</td>
              <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{categoryLabel}</td>
              <td className="whitespace-nowrap px-3 py-2">{functionLabel}</td>
              <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                {ORIGIN_LABELS[item.origin] ?? ORIGIN_LABELS.unknown}
              </td>
              <td
                className="whitespace-nowrap px-3 py-2 text-muted-foreground"
                {...(distribution === null ? {} : { title: distributionTitle(distribution) })}
              >
                {distribution === null ? '—' : `${distribution.synced}/${distribution.total}`}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                {formatModified(item.lastModifiedAt)}
              </td>
              <td className="whitespace-nowrap px-3 py-2">
                <Badge variant={DIAGNOSIS_VARIANT[item.diagnosis.state]}>{item.diagnosis.label}</Badge>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
