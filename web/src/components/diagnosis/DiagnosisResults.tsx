/**
 * 诊断结果（refine-ux-p0-p2 T5，spec 03）
 *
 * 结果只出现一次：顶部一行摘要 + 按严重度排序的扁平问题列表。
 * 每条问题给出「不改会怎样」、一个主行动入口和忽略按钮；
 * 预算、规则集版本等工程细节收进「本次诊断详情」折叠区。
 */

import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { KIND_LABEL } from '@/components/quality/ClusterList';
import { assetLink, runItemKey, type BatchRunItem } from '@/components/quality/BatchDiagnosisResults';
import type { DiagnosisSeverity, DoctorAssetKind } from '@/types/api';

export interface FlatFinding {
  key: string;
  kind: DoctorAssetKind;
  hubRelativePath: string;
  severity: DiagnosisSeverity;
  title: string;
  impact: string;
  suggestion: string;
  ruleId: string;
}

const SEVERITY_RANK: Record<DiagnosisSeverity, number> = { high: 0, medium: 1, low: 2 };

function levelLabel(severity: DiagnosisSeverity): string {
  return severity === 'high' ? '严重' : '建议';
}

function levelVariant(severity: DiagnosisSeverity): 'destructive' | 'warning' | 'secondary' {
  if (severity === 'high') return 'destructive';
  if (severity === 'medium') return 'warning';
  return 'secondary';
}

/** 展平并按严重度排序；同一资产同一条规则只出现一次 */
export function flattenFindings(items: BatchRunItem[]): FlatFinding[] {
  const seen = new Set<string>();
  const list: FlatFinding[] = [];
  for (const item of items) {
    if (item.status !== 'done' || item.report === undefined) continue;
    for (const finding of item.report.findings ?? []) {
      if (finding.ignored) continue;
      const key = `${item.kind}:${item.hubRelativePath}:${finding.ruleId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        key,
        kind: item.kind,
        hubRelativePath: item.hubRelativePath,
        severity: finding.severity,
        title: finding.title,
        impact: finding.impact,
        suggestion: finding.suggestion,
        ruleId: finding.ruleId,
      });
    }
  }
  return list.sort((a, b) => {
    const rank = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    return rank !== 0 ? rank : a.title.localeCompare(b.title);
  });
}

export function DiagnosisResults({
  items,
  running,
  rulesVersion,
  cacheHits,
  willCall,
  totalAssets,
  onRetryFailed,
  onIgnore,
}: {
  items: BatchRunItem[];
  running: boolean;
  rulesVersion: string;
  cacheHits: number;
  willCall: number;
  totalAssets: number;
  onRetryFailed: () => void;
  onIgnore: (finding: FlatFinding) => void;
}): JSX.Element {
  const done = items.filter((item) => item.status === 'done').length;
  const failed = items.filter((item) => item.status === 'failed');
  const kinds = new Set(items.map((item) => item.kind)).size;
  const findings = flattenFindings(items);
  const serious = findings.filter((finding) => finding.severity === 'high').length;
  const suggestions = findings.length - serious;

  return (
    <div className="space-y-3" data-testid="diagnosis-results">
      <Card>
        <CardContent className="space-y-2 p-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
            <span>检查了 {kinds} 类</span>
            <span className="text-muted-foreground">完成 {done} / 共 {items.length} 个资产</span>
            <span>{serious} 严重 · {suggestions} 建议</span>
            {failed.length > 0 && (
              <>
                <Badge variant="destructive">失败 {failed.length}</Badge>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={running}
                  onClick={onRetryFailed}
                >
                  重试失败的 {failed.length} 项
                </Button>
              </>
            )}
          </div>
          {!running && (
            <p role="status" className="text-xs text-muted-foreground">
              诊断完成：{kinds} 类检查，{findings.length} 个问题
            </p>
          )}
          <details className="rounded-md border border-border/60 px-3 py-2 text-xs text-muted-foreground">
            <summary className="cursor-pointer select-none">本次诊断详情</summary>
            <p className="mt-2">
              共 {totalAssets} 个资产 · 缓存命中 {cacheHits} · 将调用 {willCall} 次
              {rulesVersion !== '' ? ` · 规则集 v${rulesVersion}` : ''}
            </p>
          </details>
        </CardContent>
      </Card>

      {failed.length > 0 && (
        <Card data-testid="diagnosis-failed">
          <CardContent className="space-y-1.5 p-3 text-xs">
            {failed.map((item) => (
              <p key={runItemKey(item)} className="text-destructive">
                {KIND_LABEL[item.kind]} · {item.hubRelativePath}：{item.error ?? '诊断失败'}
              </p>
            ))}
          </CardContent>
        </Card>
      )}

      {!running && findings.length === 0 && (
        <Card>
          <CardContent className="p-6 text-center text-sm text-muted-foreground">
            {done === 0 ? '还没有可展示的诊断结果。' : '本轮未发现需要处理的问题。'}
          </CardContent>
        </Card>
      )}

      <div className="space-y-2">
        {findings.map((finding) => (
          <Card key={finding.key} data-testid={`finding-${finding.ruleId}`}>
            <CardContent className="space-y-2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={levelVariant(finding.severity)}>{levelLabel(finding.severity)}</Badge>
                <span className="text-sm font-medium">{finding.title}</span>
                <span className="text-xs text-muted-foreground">
                  {KIND_LABEL[finding.kind]} · {finding.hubRelativePath}
                </span>
              </div>
              {finding.impact !== '' && (
                <p className="text-xs text-muted-foreground">不改会怎样：{finding.impact}</p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild size="sm">
                  <Link to={assetLink(finding)}>去修复</Link>
                </Button>
                <Button variant="ghost" size="sm" onClick={() => onIgnore(finding)}>
                  忽略
                </Button>
                {finding.suggestion !== '' && (
                  <span className="text-xs text-muted-foreground">{finding.suggestion}</span>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
