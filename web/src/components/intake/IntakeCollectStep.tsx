/**
 * 收纳第 3 步（refine-intake-v2 T5，spec 01 Scenario 7）
 *
 * 只有这一屏的主行动会写盘；进度只按真实响应推进，不伪造百分比。
 * 完成后给出四格真实计数与「因未决重名跳过 N 组」，失败项可只重试失败部分。
 */

import { AlertTriangle, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ImportResult } from '@/types/api';

const GUARANTEES = [
  { title: '原文件保持不动', detail: '只读取工具侧配置，不写入、不删除' },
  { title: '同名内容跳过', detail: '不覆盖资产库里已有的版本' },
  { title: '随时可撤销', detail: '本次写入的条目可逐条回退' },
];

export function IntakeCollectStep({
  pendingCount,
  writing,
  result,
  skippedGroups,
  failures,
  onRetry,
}: {
  pendingCount: number;
  writing: boolean;
  result: ImportResult | null;
  /** 因未决重名本次跳过几组 */
  skippedGroups: number;
  failures: ImportResult['items'];
  onRetry: () => void;
}): JSX.Element {
  const counts =
    result === null
      ? null
      : [
          { label: '新增', value: result.created, tone: 'text-success' },
          { label: '合并', value: result.merged, tone: 'text-foreground' },
          { label: '跳过', value: result.skipped, tone: 'text-muted-foreground' },
          { label: '失败', value: result.errors, tone: 'text-destructive' },
        ];
  const empty = result === null && pendingCount === 0;

  return (
    <section data-testid="intake-step-collect" className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
        <div className="rounded-lg border bg-card px-6 py-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="text-14 font-semibold">写入进度</h2>
            <span className="rounded-full bg-muted px-2 py-0.5 text-12 text-muted-foreground">
              {writing ? '写入中' : result === null ? '准备就绪' : '已完成'}
            </span>
          </div>
          <p className="mt-1.5 text-14 leading-[1.65] text-muted-foreground">
            不只是收纳，也是迁移的起点：换工具、换电脑，搬这一份就够。
          </p>

          {empty ? (
            <div className="mt-5 rounded-lg border border-dashed bg-muted/20 px-5 py-6">
              <p className="text-14 font-medium text-foreground">没有可收进的新资产</p>
              <p className="mt-1 text-12 leading-relaxed text-muted-foreground">
                这次没有需要写入的条目，资产箱里的文件保持原样。
              </p>
            </div>
          ) : (
            <div className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg border bg-muted/20 px-5 py-4">
              <span className="text-[32px] font-semibold leading-none tabular-nums text-foreground">
                {pendingCount}
              </span>
              <span className="text-13 text-muted-foreground">项待写入</span>
              <span className="ml-auto text-[11px] text-muted-foreground">二进制文件默认跳过</span>
            </div>
          )}

          {skippedGroups > 0 && (
            <p className="mt-3 rounded-md bg-warning-soft px-3 py-2 text-12 text-warning">
              <span>因未决重名跳过 {skippedGroups} 组</span>
              <span>，资产箱里的同名文件保持不动</span>
            </p>
          )}

          {writing && (
            <p className="mt-3 flex items-center gap-2 text-13 text-muted-foreground" aria-live="polite">
              正在逐条写入，原文件保持不动…
            </p>
          )}

          {counts !== null && (
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {counts.map((entry) => (
                  <div key={entry.label} className="rounded-md border px-3 py-2">
                    <div className={cn('text-18 font-semibold tabular-nums', entry.tone)}>
                      {entry.value}
                    </div>
                    <div className="text-12 text-muted-foreground">{entry.label}</div>
                  </div>
                ))}
              </div>

              {failures.length > 0 && (
                <div className="space-y-2 rounded-md border border-destructive/30 p-3">
                  <p className="flex items-center gap-2 text-13 text-destructive">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    {failures.length} 项没成功，其余已收进
                  </p>
                  <ul className="space-y-1 text-12 text-muted-foreground">
                    {failures.map((item) => (
                      <li key={`${item.tool}-${item.hubTargetPath}`}>
                        <span className="font-mono text-[11px]">{item.hubTargetPath}</span>
                        {item.message !== undefined && (
                          <span className="ml-1 text-destructive">{item.message}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                  <Button size="sm" variant="outline" onClick={onRetry}>
                    只重试失败项
                  </Button>
                </div>
              )}
            </div>
          )}

          <p className="mt-5 border-t pt-4 text-12 leading-relaxed text-muted-foreground">
            这一份可以一直维护下去：改名、合版本、加规则，都在这里做，不用再去翻各个工具。
          </p>
        </div>

        <div className="rounded-lg border bg-muted/20 px-5 py-4">
          <p className="text-12 font-medium text-muted-foreground">会发生什么</p>
          <ul className="mt-3 space-y-3">
            {GUARANTEES.map((entry) => (
              <li key={entry.title} className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-success-soft text-success"
                >
                  <Check className="h-2.5 w-2.5" strokeWidth={4} />
                </span>
                <span className="text-12 leading-relaxed">
                  <span className="font-medium text-foreground">{entry.title}</span>
                  <br />
                  <span className="text-muted-foreground">{entry.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
