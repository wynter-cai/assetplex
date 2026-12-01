/**
 * 单条问题卡：固定四段结构（redesign-asset-lifecycle T17，spec G3）
 *
 * 每条问题固定包含：证据（文件 + 行）/ 判定依据 / 建议 / 应用·忽略。
 * 忽略复用既有忽略清单（ruleId + 路径 + 内容哈希），忽略后该条退出问题队列；
 * 应用入口只给「可修复且证据充分」的问题，应用动作统一走修复流（草案 + diff 确认）。
 */

import { Badge } from '@/components/ui/badge';
import type { DiagnosisSeverity, FindingEvidence, RuleFinding } from '@/types/api';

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

/** 证据定位：路径 + 行号；行号缺失（片段制证据）标注片段序号，不冒充行号 */
function evidenceLocation(item: FindingEvidence, index: number): string {
  const path = item.hubRelativePath;
  if (item.line !== null) return `${path}:${item.line}`;
  return `${path} · 片段序号 ${item.snippetIndex ?? index + 1}`;
}

export interface FindingCardProps {
  finding: RuleFinding;
  /** 传入即可提供忽略入口（持久化到忽略清单；批量报告不传保持只读） */
  onIgnore?: (finding: RuleFinding) => void;
  /** 传入即可给可修复问题提供应用入口（进入修复流；批量报告不传保持只读） */
  onApply?: (finding: RuleFinding) => void;
}

export function FindingCard({ finding, onIgnore, onApply }: FindingCardProps): JSX.Element {
  const canApply = onApply !== undefined && finding.fixable && !finding.insufficientEvidence;
  const suggestion = finding.suggestion !== '' ? finding.suggestion : null;
  return (
    <li className="text-xs space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={severityVariant(finding.severity)}>{SEVERITY_LABEL[finding.severity]}</Badge>
        <span className="font-mono text-[11px] text-muted-foreground">{finding.ruleId}</span>
        <Badge variant="outline">{finding.source === 'llm' ? 'AI' : '规则'}</Badge>
        <Badge variant="outline">置信度 {finding.confidence}</Badge>
        {finding.fixable && !finding.insufficientEvidence && <Badge variant="secondary">可修复</Badge>}
      </div>

      {/* 第一段：证据（文件 + 行） */}
      <section aria-label="证据（文件 + 行）" className="space-y-1">
        <p className="font-medium">证据（文件 + 行）</p>
        {finding.evidence.length === 0 ? (
          <p className="text-muted-foreground">证据不足，无法确定</p>
        ) : (
          finding.evidence.map((item, index) => (
            <div key={`${item.hubRelativePath}-${index}`}>
              <p className="font-mono text-[11px] text-muted-foreground">{evidenceLocation(item, index)}</p>
              <pre className="whitespace-pre-wrap break-words font-mono text-[11px]">{item.snippet}</pre>
            </div>
          ))
        )}
      </section>

      {/* 第二段：判定依据 */}
      <section aria-label="判定依据" className="space-y-1">
        <p className="font-medium">判定依据</p>
        <p>
          {finding.ruleId} · {finding.title}
        </p>
        {finding.finding !== '' && finding.finding !== finding.title && (
          <p className="text-muted-foreground">{finding.finding}</p>
        )}
        {finding.impact !== '' && <p className="text-muted-foreground">影响：{finding.impact}</p>}
      </section>

      {/* 第三段：建议 */}
      <section aria-label="建议" className="space-y-1">
        <p className="font-medium">建议</p>
        {finding.insufficientEvidence || suggestion === null ? (
          <p className="text-muted-foreground">证据不足，无法确定</p>
        ) : (
          <p className="text-muted-foreground">{suggestion}</p>
        )}
      </section>

      {/* 第四段：应用 / 忽略 */}
      <section aria-label="应用 / 忽略" className="flex items-center gap-2">
        <p className="font-medium">应用 / 忽略</p>
        {canApply && (
          <button
            type="button"
            className="text-[11px] text-primary underline underline-offset-2"
            onClick={() => onApply?.(finding)}
          >
            应用修复
          </button>
        )}
        {onIgnore !== undefined && (
          <button
            type="button"
            className="text-[11px] text-primary underline underline-offset-2"
            onClick={() => onIgnore(finding)}
          >
            忽略
          </button>
        )}
        {onIgnore === undefined && onApply === undefined && (
          <span className="text-muted-foreground">批量报告只读，逐条操作请进入资产详情</span>
        )}
      </section>
    </li>
  );
}
