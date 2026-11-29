/**
 * 诊断建议列表与采纳底栏（redesign-identity-workbench T12）
 *
 * 结果按严重度排序；默认全不勾选；证据、影响、建议改法完整呈现；
 * 全选 / 全部忽略在左下角，主操作在右下角，底栏保持单行。
 */

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { DiagnosisSuggestion } from '@/types/api';

const SEVERITY_LABEL = { high: '高', medium: '中', low: '低' } as const;
const SEVERITY_VARIANT = { high: 'destructive', medium: 'warning', low: 'outline' } as const;
const SEVERITY_ORDER = { high: 0, medium: 1, low: 2 } as const;

function sortBySeverity(items: DiagnosisSuggestion[]): DiagnosisSuggestion[] {
  return [...items].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

interface DiffProps {
  before: string;
  after: string;
}

function PatchDiff({ before, after }: DiffProps): JSX.Element {
  const beforeLines = before.split('\n');
  const afterLines = after.split('\n');
  return (
    <div className="grid gap-2 sm:grid-cols-2" data-testid="suggestion-diff">
      <div className="rounded-md border bg-destructive/5">
        <div className="border-b px-2.5 py-1 text-12 text-muted-foreground">现在</div>
        <pre className="overflow-x-auto whitespace-pre-wrap px-2.5 py-2 font-mono text-12 leading-relaxed">
          {beforeLines.map((line, index) => (
            <div key={`old-${index}`} className="text-destructive">- {line}</div>
          ))}
        </pre>
      </div>
      <div className="rounded-md border bg-success/5">
        <div className="border-b px-2.5 py-1 text-12 text-muted-foreground">建议</div>
        <pre className="overflow-x-auto whitespace-pre-wrap px-2.5 py-2 font-mono text-12 leading-relaxed">
          {afterLines.map((line, index) => (
            <div key={`new-${index}`} className="text-success">+ {line}</div>
          ))}
        </pre>
      </div>
    </div>
  );
}

interface SuggestionListProps {
  suggestions: DiagnosisSuggestion[];
  selected: ReadonlySet<string>;
  onToggle: (id: string, checked: boolean) => void;
  onToggleAll: () => void;
  onIgnore: (id: string) => void;
  onIgnorePermanent: (id: string) => void;
  onIgnoreAll: () => void;
  onApply: () => void;
  /** 无 patch 的静态建议只能手动改：打开正文编辑 */
  onEdit: () => void;
  applying: boolean;
  /** 运行时的降级说明（仅静态 / 语义未完成） */
  notice: string | null;
  /** 本次是否配置了 AI：决定降级提示给「去配置」还是「检查设置」 */
  aiConfigured: boolean;
  /** AI 实际参与时的来源信息：让用户确认调用成功 */
  provenance: { model: string; sentChars: number; cached: boolean; generatedAt: string } | null;
  skippedCount: number;
}

export function SuggestionList({
  suggestions,
  selected,
  onToggle,
  onToggleAll,
  onIgnore,
  onIgnorePermanent,
  onIgnoreAll,
  onApply,
  onEdit,
  applying,
  notice,
  aiConfigured,
  provenance,
  skippedCount,
}: SuggestionListProps): JSX.Element {
  const [openDiff, setOpenDiff] = useState<Set<string>>(new Set());
  const items = sortBySeverity(suggestions);
  const counts = {
    high: items.filter((item) => item.severity === 'high').length,
    medium: items.filter((item) => item.severity === 'medium').length,
  };
  const patched = items.filter((item) => item.patch !== undefined);
  const allSelected = patched.length > 0 && patched.every((item) => selected.has(item.id));

  const toggleDiff = (id: string): void => {
    setOpenDiff((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pb-3">
        <div className="flex flex-wrap items-center gap-2 text-13">
          <Badge variant={items.length > 0 ? 'warning' : 'success'}>
            {items.length > 0 ? '需关注' : '健康'}
          </Badge>
          <span>
            {items.length} 条建议 · 高 {counts.high} · 中 {counts.medium}
            {items.length - patched.length > 0 ? ` · ${items.length - patched.length} 条需手动改` : ''}
            {skippedCount > 0 ? ` · 已跳过 ${skippedCount} 条规则` : ''}
          </span>
        </div>
        {provenance !== null && (
          <p className="text-12 text-muted-foreground" data-testid="diagnosis-provenance">
            {provenance.cached ? '复用上次 AI 结论' : 'AI 语义已参与'} · {provenance.model} · 发送{' '}
            {provenance.sentChars.toLocaleString()} 字 ·{' '}
            {new Date(provenance.generatedAt).toLocaleString('zh-CN', { hour12: false })}
          </p>
        )}
        {notice !== null && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-13 text-warning">
            <span>{notice}</span>
            <Link to="/settings" className="shrink-0 font-medium underline underline-offset-2">
              {aiConfigured ? '检查 AI 设置' : '去配置 AI'}
            </Link>
          </div>
        )}

        {items.length === 0 && (
          <p className="rounded-md border bg-muted/30 px-3 py-6 text-center text-13 text-muted-foreground">
            本次没有发现问题
          </p>
        )}

        {items.map((item) => {
          const checked = selected.has(item.id);
          const diffOpen = openDiff.has(item.id);
          return (
            <div key={item.id} className="rounded-lg border">
              <div className="flex items-start gap-2.5 p-3">
                <input
                  type="checkbox"
                  className="mt-1"
                  aria-label={`采纳：${item.title}`}
                  checked={checked}
                  disabled={item.patch === undefined}
                  title={item.patch === undefined ? '这条建议没有可直接替换的原文，需要手动编辑' : undefined}
                  onChange={(event) => onToggle(item.id, event.target.checked)}
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={SEVERITY_VARIANT[item.severity]} className="text-12">
                      {SEVERITY_LABEL[item.severity]}
                    </Badge>
                    <span className="font-mono text-12 text-muted-foreground">{item.ruleId}</span>
                    <span className="text-14 font-medium">{item.title}</span>
                    {item.insufficientEvidence === true && (
                      <Badge variant="outline" className="text-12">
                        证据不足
                      </Badge>
                    )}
                    {item.patch === undefined && (
                      <Badge variant="outline" className="text-12">
                        需手动改
                      </Badge>
                    )}
                  </div>
                  <p className="text-13 text-muted-foreground">{item.finding}</p>
                  <p className="text-13">影响：{item.impact}</p>
                  <p className="text-13">建议：{item.suggestion}</p>
                  {item.evidence.length > 0 && (
                    <ul className="space-y-0.5">
                      {item.evidence.map((evidence, index) => (
                        <li key={`${item.id}-ev-${index}`} className="text-12 text-muted-foreground">
                          {evidence.line !== undefined ? `第 ${evidence.line} 行：` : ''}
                          <span className="font-mono">{evidence.snippet}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex items-center gap-3">
                    {item.patch !== undefined && (
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className="h-auto p-0 text-12"
                        onClick={() => toggleDiff(item.id)}
                      >
                        {diffOpen ? '收起差异' : '查看差异'}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="h-auto p-0 text-12 text-muted-foreground"
                      onClick={onEdit}
                    >
                      去编辑
                    </Button>
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="h-auto p-0 text-12 text-muted-foreground"
                      onClick={() => onIgnore(item.id)}
                    >
                      本次忽略
                    </Button>
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="h-auto p-0 text-12 text-muted-foreground"
                      onClick={() => onIgnorePermanent(item.id)}
                    >
                      永久忽略
                    </Button>
                  </div>
                  {diffOpen && item.patch !== undefined && (
                    <PatchDiff before={item.patch.before} after={item.patch.after} />
                  )}
                  {item.patch === undefined && (
                    <p className="rounded bg-muted/40 px-2 py-1.5 text-12 text-muted-foreground">
                      这条没有可直接替换的原文，需要手动编辑；点下方「去编辑」按建议改。
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex shrink-0 flex-nowrap items-center gap-3 border-t pt-3" data-testid="suggestion-foot">
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-auto shrink-0 whitespace-nowrap p-0 text-12"
          onClick={onToggleAll}
          disabled={patched.length === 0}
        >
          {allSelected ? '取消全选' : '全选'}
        </Button>
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-auto shrink-0 whitespace-nowrap p-0 text-12 text-muted-foreground"
          onClick={onIgnoreAll}
          disabled={items.length === 0}
        >
          全部忽略
        </Button>
        <span className="ml-auto shrink-0 whitespace-nowrap text-12 text-muted-foreground">
          已选 {selected.size} / {items.length} 条
        </span>
        <Button
          type="button"
          size="sm"
          className={cn('shrink-0 whitespace-nowrap')}
          disabled={selected.size === 0 || applying}
          onClick={onApply}
        >
          {applying ? '保存中…' : `采纳 ${selected.size} 条并保存为新版`}
        </Button>
      </div>
    </div>
  );
}
