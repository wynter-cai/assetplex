/**
 * 非资产技能折叠入口（refactor-skill-overview Scenario 2/4/10）
 *
 * 工作区技能（项目级未入库）与本机环境技能（市场/插件/内置）都不算资产，
 * 默认不公示：底部各一格折叠入口，展开时才按 scope 查询；收藏操作经详情面板保留。
 */

import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { SkillCard } from './SkillCard';
import { ENV_PROVENANCE_ORDER, PROVENANCE_LABELS } from './skill-labels';
import type { SkillInfo, SkillListResult } from '@/types/api';

export type ScopeSkillsPanelScope = 'environment' | 'workspace';

interface ScopeSkillsPanelProps {
  scope: ScopeSkillsPanelScope;
  open: boolean;
  onToggle: () => void;
  /** 该口径条目数（来自资产口径响应的 countByScope，随收藏联动 -1） */
  count: number;
  selectedId: string | null;
  onSelect: (s: SkillInfo) => void;
}

const PANEL_COPY: Record<ScopeSkillsPanelScope, { title: string; description: string; empty: string }> = {
  environment: {
    title: '本机技能环境',
    description: '市场安装 / 插件自带 / 官方内置技能属于本机环境，随时可重装；收藏后才进入资产管理',
    empty: '环境中暂无未收藏技能',
  },
  workspace: {
    title: '工作区技能',
    description: '项目工作区里的技能副本不计入资产；收藏后才进入资产管理',
    empty: '工作区中暂无未收藏技能',
  },
};

/** 环境按出处分组（市场安装 → 插件自带 → 官方内置） */
function buildEnvGroups(items: SkillListResult['items']): Array<{ key: string; label: string; items: SkillInfo[] }> {
  const groups: Array<{ key: string; label: string; items: SkillInfo[] }> = [];
  for (const key of ENV_PROVENANCE_ORDER) {
    const groupItems = items.filter((s) => s.provenance === key);
    if (groupItems.length > 0) groups.push({ key, label: PROVENANCE_LABELS[key], items: groupItems });
  }
  return groups;
}

/** 工作区技能按工作区名分组，条目多的排前 */
function buildWorkspaceGroups(items: SkillListResult['items']): Array<{ key: string; label: string; items: SkillInfo[] }> {
  const buckets = new Map<string, SkillInfo[]>();
  for (const item of items) {
    const key = item.workspaceName ?? '未知工作区';
    const bucket = buckets.get(key);
    if (bucket) bucket.push(item);
    else buckets.set(key, [item]);
  }
  return Array.from(buckets.entries())
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([key, groupItems]) => ({ key, label: key, items: groupItems }));
}

export function ScopeSkillsPanel({
  scope,
  open,
  onToggle,
  count,
  selectedId,
  onSelect,
}: ScopeSkillsPanelProps): JSX.Element {
  const { data, isLoading } = useQuery({
    queryKey: ['skills', scope],
    queryFn: () => api.listSkills({ scope }),
    enabled: open,
    // 收起再展开时沿用上一份数据渲染，不闪骨架（与主视图同一惯例）
    placeholderData: keepPreviousData,
  });

  const groups = data
    ? scope === 'environment'
      ? buildEnvGroups(data.items)
      : buildWorkspaceGroups(data.items)
    : [];
  const copy = PANEL_COPY[scope];

  return (
    <section className="mt-4 border-t pt-4" data-testid={`scope-panel-${scope}`}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        {copy.title} {count}
      </button>
      <p className="mt-1 text-xs text-muted-foreground">{copy.description}</p>

      {open && (
        <div className="mt-4 space-y-6">
          {isLoading && !data && (
            <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(270px,100%),1fr))]">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-32 rounded-lg" />
              ))}
            </div>
          )}
          {!isLoading && groups.length === 0 && (
            <p className="text-sm text-muted-foreground">{copy.empty}</p>
          )}
          {groups.map((group) => (
            <div key={group.key}>
              <h2 className="text-sm font-semibold mb-2 flex items-center gap-2">
                {group.label}
                <span className="text-xs font-normal text-muted-foreground">{group.items.length}</span>
              </h2>
              <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(270px,100%),1fr))]">
                {group.items.map((skill) => (
                  <SkillCard
                    key={skill.id}
                    skill={skill}
                    active={selectedId === skill.id}
                    checked={false}
                    onSelect={onSelect}
                    onCheckChange={() => undefined}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
