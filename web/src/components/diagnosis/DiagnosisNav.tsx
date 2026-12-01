/**
 * 资产诊断子页导航（redesign-asset-lifecycle T13，spec G1）
 *
 * 旧质量中心的四项能力迁移后全部挂在 `/diagnosis` 下，入口收敛在诊断页内，
 * 不再新增一级导航。条目为静态路由映射，不读接口。
 */

import { Link, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';

export interface DiagnosisEntry {
  to: string;
  label: string;
  hint: string;
}

/** 顺序即诊断页内渲染顺序；四类对象为本页，其余为子页入口 */
export const DIAGNOSIS_ENTRIES: DiagnosisEntry[] = [
  { to: '/diagnosis', label: '四类对象', hint: '整体一致性 / 身份 / 能力目录 / 技能分区诊断' },
  { to: '/diagnosis/report', label: '体检报告', hint: '全库问题按类型聚类' },
  { to: '/diagnosis/batch', label: '跨类别批量诊断', hint: '圈定一批资产复检' },
  { to: '/diagnosis/rules', label: '规则与忽略', hint: '规则集、用户规则与忽略清单' },
  { to: '/diagnosis/criteria', label: '裁决准则', hint: '冲突仲裁与诊断依据' },
  { to: '/diagnosis/duplicates', label: '重复治理', hint: '扫描重复条目并归档式合并' },
];

export function DiagnosisNav(): JSX.Element {
  const { pathname } = useLocation();

  return (
    <nav aria-label="诊断导航" className="flex flex-wrap gap-2">
      {DIAGNOSIS_ENTRIES.map((entry) => {
        const active = pathname === entry.to;
        return (
          <Link
            key={entry.to}
            to={entry.to}
            title={entry.hint}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'rounded-md border px-3 py-1.5 text-xs transition-colors',
              active
                ? 'border-primary bg-primary/5 font-medium text-primary'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            {entry.label}
          </Link>
        );
      })}
    </nav>
  );
}
