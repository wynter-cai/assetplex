/**
 * 单资产问题清单（refactor-asset-pipeline T8 → redesign-asset-lifecycle T17）
 *
 * 优先读 `findings`（含规则编号、置信度、来源、证据），旧响应缺 findings 时回退 `issues`。
 * 每条问题走 FindingCard 固定四段：证据（文件 + 行）/ 判定依据 / 建议 / 应用·忽略。
 * 被忽略的问题不再出现在队列，只在「已忽略 N 条」汇总披露（恢复入口在 /diagnosis/rules）。
 */

import { Badge } from '@/components/ui/badge';
import { FindingCard } from './FindingCard';
import type { DiagnosisIssue, DiagnosisReport, DiagnosisSeverity, RuleFinding } from '@/types/api';

const SEVERITY_LABEL: Record<DiagnosisSeverity, string> = {
  high: '高',
  medium: '中',
  low: '低',
};

function severityVariant(severity: DiagnosisSeverity): 'destructive' | 'warning' | 'secondary' {
  if (severity === 'high') return 'destructive';
  if (severity === 'medium') return 'warning';
  return 'secondary';
}

/** 旧响应（无 findings）的兼容渲染：保持既有文案与准则链接 */
function LegacyRow({ issue }: { issue: DiagnosisIssue }): JSX.Element {
  return (
    <li className="text-xs space-y-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={severityVariant(issue.severity)}>{SEVERITY_LABEL[issue.severity]}</Badge>
        {issue.criterion.startsWith('mechanical:') ? (
          <Badge variant="outline">机械检查</Badge>
        ) : (
          <a
            className="text-primary underline underline-offset-2"
            href={`/criteria?slug=${encodeURIComponent(issue.criterion)}`}
          >
            {issue.criterion}
          </a>
        )}
        {issue.fixable && <Badge variant="secondary">可修复</Badge>}
      </div>
      <p className="font-medium">{issue.finding}</p>
      <p className="text-muted-foreground">{issue.suggestion}</p>
    </li>
  );
}

export interface IssueListProps {
  report: DiagnosisReport;
  /** 传入即可在单条 finding 上提供忽略 / 应用（批量报告不传，保持只读） */
  onIgnore?: (finding: RuleFinding) => void;
  onApply?: (finding: RuleFinding) => void;
}

export function IssueList({ report, onIgnore, onApply }: IssueListProps): JSX.Element {
  const findings = report.findings;
  if (findings !== undefined && findings.length > 0) {
    const queue = findings.filter((item) => !item.ignored);
    const ignoredCount = findings.length - queue.length;
    if (queue.length === 0) {
      return (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">未发现需要处理的问题</p>
          {ignoredCount > 0 && <p className="text-xs text-muted-foreground">已忽略 {ignoredCount} 条</p>}
        </div>
      );
    }
    return (
      <div className="space-y-2">
        <ul className="space-y-2">
          {queue.map((finding) => (
            <FindingCard
              key={finding.id}
              finding={finding}
              {...(onIgnore === undefined ? {} : { onIgnore })}
              {...(onApply === undefined ? {} : { onApply })}
            />
          ))}
        </ul>
        {ignoredCount > 0 && (
          <p className="text-xs text-muted-foreground">已忽略 {ignoredCount} 条</p>
        )}
      </div>
    );
  }

  if (report.issues.length === 0) {
    return <p className="text-xs text-muted-foreground">未发现违反已启用准则的问题</p>;
  }

  return (
    <ul className="space-y-2">
      {report.issues.map((issue, index) => (
        <LegacyRow key={`${issue.criterion}-${index}`} issue={issue} />
      ))}
    </ul>
  );
}
