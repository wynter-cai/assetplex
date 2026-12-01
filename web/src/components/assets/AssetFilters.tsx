import { useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  categoryOptionsForList,
  functionOptionsForList,
  originOptionsForList,
} from './asset-list-model';
import type { AssetListFilters } from './asset-list-model';
import type { AssetListItem } from '@/types/api';

interface AssetFiltersProps {
  items: readonly AssetListItem[];
  categories: readonly { code: string; label: string }[];
  filters: AssetListFilters;
  /** URL 锁定的类别：不再给类别下拉，避免与地址双轨 */
  lockedCategory: string | null;
  onChange: (next: AssetListFilters) => void;
}

const selectClass = 'h-9 rounded-md border bg-background px-2 text-xs cursor-pointer';
/** 职能超过这个数就折叠为「更多」（spec D3） */
const FUNCTION_VISIBLE_LIMIT = 6;

function Chip({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: ReactNode;
  onClick: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'rounded-full border px-2.5 py-0.5 text-xs transition-colors',
        active ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent',
      )}
    >
      {children}
    </button>
  );
}

/**
 * 资产清单筛选条：搜索 + 类别 + 职能 + 来源 + 排序
 *
 * spec: redesign-asset-lifecycle D3/D4。类别/职能/来源全部从数据聚合；
 * 职能只在存在技能行时出现，超过 6 个折叠为「更多」。
 */
export function AssetFilters({
  items,
  categories,
  filters,
  lockedCategory,
  onChange,
}: AssetFiltersProps): JSX.Element {
  const [expanded, setExpanded] = useState(false);
  const categoryOptions = categoryOptionsForList(items, categories);
  const functionOptions = functionOptionsForList(items);
  const originOptions = originOptionsForList(items);
  const visibleFunctions = expanded
    ? functionOptions
    : functionOptions.slice(0, FUNCTION_VISIBLE_LIMIT);

  return (
    <div className="mb-3 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="搜索资产名称..."
            value={filters.search}
            onChange={(event) => onChange({ ...filters, search: event.target.value })}
            className="h-9 pl-8"
          />
        </div>

        {lockedCategory === null && (
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            类别
            <select
              aria-label="按类别筛选"
              className={selectClass}
              value={filters.category}
              onChange={(event) => onChange({ ...filters, category: event.target.value })}
            >
              <option value="all">全部类别</option>
              {categoryOptions.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          来源
          <select
            aria-label="按来源筛选"
            className={selectClass}
            value={filters.origin}
            onChange={(event) =>
              onChange({ ...filters, origin: event.target.value as AssetListFilters['origin'] })
            }
          >
            <option value="all">全部来源</option>
            {originOptions.map((option) => (
              <option key={option.code} value={option.code}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          排序
          <select
            aria-label="排序方式"
            className={selectClass}
            value={filters.sort}
            onChange={(event) =>
              onChange({ ...filters, sort: event.target.value as AssetListFilters['sort'] })
            }
          >
            <option value="default">类别 + 名称</option>
            <option value="updated">更新时间倒序</option>
          </select>
        </label>
      </div>

      {functionOptions.length > 0 && (
        <div role="group" aria-label="按职能筛选" className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-muted-foreground">职能</span>
          <Chip
            active={filters.functionCategory === 'all'}
            onClick={() => onChange({ ...filters, functionCategory: 'all' })}
          >
            全部
          </Chip>
          {visibleFunctions.map((option) => (
            <Chip
              key={option.code}
              active={filters.functionCategory === option.code}
              onClick={() =>
                onChange({
                  ...filters,
                  functionCategory: option.code as AssetListFilters['functionCategory'],
                })
              }
            >
              {option.label}
              <span aria-hidden="true" className="ml-1 text-[10px] opacity-70">
                {option.count}
              </span>
            </Chip>
          ))}
          {functionOptions.length > FUNCTION_VISIBLE_LIMIT && (
            <button
              type="button"
              onClick={() => setExpanded((value) => !value)}
              className="text-xs text-muted-foreground underline"
            >
              {expanded ? '收起' : '更多'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
