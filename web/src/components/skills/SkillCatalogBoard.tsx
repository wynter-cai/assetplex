/**
 * 技能分类全貌看板（refactor-skill-overview）
 *
 * 结构：资产概览 + 一行来源 chips + 单列用途行。
 * - chips：我的库 / 个人目录（筛库状态）、工作区 / 本机环境（展开底部折叠区）
 * - 用途：只展示有技能的分组，单列紧凑行；「其他」默认收起，行内不放动作
 * - 折叠行只显示名称/数量/最近更新/非零诊断状态；诊断与分发入口在展开区
 *
 * spec: 设计文档/changes/refactor-skill-overview/specs/skill-overview.spec.md（Scenario 4-7）
 */

import { useState } from 'react';
import { AlertCircle, ChevronDown, ChevronRight, FolderTree, Loader2, Stethoscope, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { LibraryStatus, SkillCatalogGroup, SkillCatalogOverview, SkillInfo } from '@/types/api';

export interface SkillCatalogBoardProps {
  overview: SkillCatalogOverview | undefined;
  /** 与列表同源的条目（catalog 响应 items），用于展开预览与分组操作 */
  items: SkillInfo[];
  loading?: boolean;
  /** 统计接口失败：只降级本区域，不影响下方列表 */
  error?: unknown;
  onRetry?: () => void;
  onOpenSkill?: (skill: SkillInfo) => void;
  /** 分组行「诊断本类 / 分发本类」；缺省不渲染入口 */
  onDiagnoseGroup?: (items: SkillInfo[]) => void;
  onDistributeGroup?: (items: SkillInfo[]) => void;
  /** 当前库状态筛选（chips 高亮） */
  statusFilter?: LibraryStatus | 'all';
  onToggleStatus?: (status: LibraryStatus) => void;
  /** 工作区 / 本机环境折叠区展开态（chips 高亮） */
  workspaceOpen?: boolean;
  environmentOpen?: boolean;
  onToggleWorkspace?: () => void;
  onToggleEnvironment?: () => void;
}

/** ISO → 「2026-11-14」；解析不出来返回空串，不伪造时间 */
function formatDay(iso: string | null): string {
  if (iso === null) return '';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const month = String(at.getMonth() + 1).padStart(2, '0');
  const day = String(at.getDate()).padStart(2, '0');
  return `${at.getFullYear()}-${month}-${day}`;
}

/** 分组内的技能：按最近更新倒序 */
function groupSkills(items: SkillInfo[], key: string): SkillInfo[] {
  return items
    .filter((skill) => skill.functionCategory === key)
    .sort((a, b) => (b.lastModifiedAt ?? '').localeCompare(a.lastModifiedAt ?? ''));
}

/** 诊断分布文案：只显示非零状态，全部未诊断时不输出四个 0 */
function diagnosisDistribution(group: SkillCatalogGroup, unavailable: boolean): string {
  if (unavailable) return '诊断分布统计暂不可用';
  const d = group.diagnosis;
  const parts: string[] = [];
  if (d.atRisk > 0) parts.push(`有风险 ${d.atRisk}`);
  if (d.needsAttention > 0) parts.push(`需关注 ${d.needsAttention}`);
  if (d.healthy > 0) parts.push(`健康 ${d.healthy}`);
  if (d.stale > 0) parts.push(`已过期 ${d.stale}`);
  if (d.unchecked > 0) parts.push(`未诊断 ${d.unchecked}`);
  return parts.join(' · ');
}

interface ChipProps {
  label: string;
  count: number;
  testId: string;
  active?: boolean;
  title?: string;
  onClick?: () => void;
}

function SourceChip({ label, count, testId, active = false, title, onClick }: ChipProps): JSX.Element {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={active}
      title={title}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs transition-colors',
        active ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent',
      )}
    >
      <span>{label}</span>
      <span className="font-medium text-foreground">{count}</span>
    </button>
  );
}

function ExpandedSkills({
  skills,
  onOpenSkill,
}: {
  skills: SkillInfo[];
  onOpenSkill?: (skill: SkillInfo) => void;
}): JSX.Element {
  return (
    <ul className="border-t px-2 py-1">
      {skills.map((skill) => (
        <li key={skill.id}>
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-xs hover:bg-accent"
            onClick={() => onOpenSkill?.(skill)}
          >
            <span className="truncate">{skill.name}</span>
            {skill.diagnosis !== undefined && (
              <span className="shrink-0 text-muted-foreground">
                {skill.diagnosis.stale
                  ? '已过期'
                  : `${skill.diagnosis.issueCounts.high + skill.diagnosis.issueCounts.medium + skill.diagnosis.issueCounts.low} 个问题`}
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

interface GroupRowProps {
  group: SkillCatalogGroup;
  open: boolean;
  skills: SkillInfo[];
  diagnosisUnavailable: boolean;
  onToggle: () => void;
  onOpenSkill?: (skill: SkillInfo) => void;
  onDiagnoseGroup?: (items: SkillInfo[]) => void;
  onDistributeGroup?: (items: SkillInfo[]) => void;
}

function GroupRow(props: GroupRowProps): JSX.Element {
  const { group, open, skills, diagnosisUnavailable } = props;
  const latest = formatDay(group.latestModifiedAt);
  const diagnosis = diagnosisDistribution(group, diagnosisUnavailable);
  const other = group.key === 'other';

  return (
    <div
      className={cn('rounded-md border', other && 'bg-muted/30')}
      data-testid={`catalog-group-function-${group.key}`}
    >
      <div className="flex items-center gap-1 px-1.5 py-0.5">
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${open ? '收起' : '展开'}${group.label}分组`}
          onClick={props.onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 rounded px-1.5 py-1 text-left text-xs hover:bg-accent"
        >
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <span className={cn('font-medium', other && 'text-muted-foreground')}>{group.label}</span>
          <span className="text-muted-foreground">{group.count}</span>
          {latest !== '' && <span className="text-muted-foreground">最近更新 {latest}</span>}
          {diagnosis !== '' && <span className="truncate text-muted-foreground">{diagnosis}</span>}
        </button>
      </div>
      {open && (
        <>
          {(props.onDiagnoseGroup !== undefined || props.onDistributeGroup !== undefined) && (
            <div className="flex justify-end gap-1 border-t px-2 py-1">
              {props.onDiagnoseGroup !== undefined && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-1.5 text-[11px]"
                  onClick={() => props.onDiagnoseGroup?.(skills)}
                >
                  <Stethoscope className="h-3 w-3 mr-0.5" />
                  诊断本类
                </Button>
              )}
              {props.onDistributeGroup !== undefined && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-1.5 text-[11px]"
                  onClick={() => props.onDistributeGroup?.(skills)}
                >
                  <Upload className="h-3 w-3 mr-0.5" />
                  分发本类
                </Button>
              )}
            </div>
          )}
          <ExpandedSkills
            skills={skills}
            {...(props.onOpenSkill === undefined ? {} : { onOpenSkill: props.onOpenSkill })}
          />
        </>
      )}
    </div>
  );
}

export function SkillCatalogBoard(props: SkillCatalogBoardProps): JSX.Element {
  const [expanded, setExpanded] = useState<string | null>(null);
  const { overview, items, error } = props;

  if (error !== undefined) {
    return (
      <section aria-label="技能分类看板" className="mb-4 rounded-lg border bg-card p-3">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <AlertCircle className="h-3.5 w-3.5" />
          统计暂不可用，下方技能列表不受影响
        </p>
        {props.onRetry !== undefined && (
          <Button variant="outline" size="sm" className="mt-2 h-7 px-2 text-xs" onClick={props.onRetry}>
            重试
          </Button>
        )}
      </section>
    );
  }

  if (overview === undefined) {
    return (
      <section aria-label="技能分类看板" className="mb-4 rounded-lg border bg-card p-3">
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          {props.loading === true ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          统计加载中…
        </p>
      </section>
    );
  }

  const diagnosisUnavailable = overview.partial?.diagnosisUnavailable === true;
  const statusFilter = props.statusFilter ?? 'all';
  const visibleGroups = overview.groups.function.filter((group) => group.count > 0);

  return (
    <section aria-label="技能分类看板" className="mb-4 rounded-lg border bg-card p-3">
      <div className="mb-2 flex flex-wrap items-baseline gap-2">
        <h2 className="text-sm font-semibold">技能全貌</h2>
        <span className="text-xs text-muted-foreground">资产技能 {overview.total} 个</span>
        <span className="text-xs text-muted-foreground">
          待诊断 {overview.diagnosis.unchecked} · 未过期摘要 {overview.diagnosis.checked}
          {overview.diagnosis.stale > 0 ? ` · 已过期 ${overview.diagnosis.stale}` : ''}
        </span>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <SourceChip
          testId="catalog-chip-library"
          label="我的库"
          count={overview.countByStatus.in}
          active={statusFilter === 'in'}
          onClick={() => props.onToggleStatus?.('in')}
        />
        <SourceChip
          testId="catalog-chip-personal"
          label="个人目录"
          count={overview.countByStatus.out}
          active={statusFilter === 'out'}
          onClick={() => props.onToggleStatus?.('out')}
        />
        <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
        <SourceChip
          testId="catalog-chip-workspace"
          label="工作区"
          count={overview.countByScope.workspace}
          active={props.workspaceOpen === true}
          title="项目工作区里的技能副本，不计入资产；展开可收藏"
          onClick={props.onToggleWorkspace}
        />
        <SourceChip
          testId="catalog-chip-environment"
          label="本机环境"
          count={overview.countByScope.environment}
          active={props.environmentOpen === true}
          title="市场安装 / 插件自带 / 官方内置，未收藏前不计入资产"
          onClick={props.onToggleEnvironment}
        />
      </div>

      {overview.total === 0 ? (
        <p className="text-xs text-muted-foreground">暂无技能</p>
      ) : (
        <div>
          <h3 className="mb-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <FolderTree className="h-3 w-3" aria-hidden="true" />
            按用途
          </h3>
          <div className="space-y-1">
            {visibleGroups.map((group) => {
              const key = `function:${group.key}`;
              return (
                <GroupRow
                  key={key}
                  group={group}
                  open={expanded === key}
                  skills={groupSkills(items, group.key)}
                  diagnosisUnavailable={diagnosisUnavailable}
                  onToggle={() => setExpanded((prev) => (prev === key ? null : key))}
                  {...(props.onOpenSkill === undefined ? {} : { onOpenSkill: props.onOpenSkill })}
                  {...(props.onDiagnoseGroup === undefined ? {} : { onDiagnoseGroup: props.onDiagnoseGroup })}
                  {...(props.onDistributeGroup === undefined ? {} : { onDistributeGroup: props.onDistributeGroup })}
                />
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
