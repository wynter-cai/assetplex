/**
 * 收纳第 4 步 · 完成（refine-intake-v2 T5，spec 01 Scenario 8）
 *
 * 三个并列实心出口（查看 / 诊断 / 分发）+ 回退文字链：完成不是终点，是下一轮的起点。
 */

import { Check } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ONB_TITLE } from '@/components/onboarding/ScreenFrame';

export function IntakeDoneStep({
  stats,
}: {
  stats: Array<{ label: string; value: number }>;
}): JSX.Element {
  const navigate = useNavigate();

  return (
    <section data-testid="intake-step-done" className="rounded-lg border bg-card px-6 py-6">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-success-soft text-success"
        >
          <Check className="h-4 w-4" strokeWidth={3} />
        </span>
        <div className="min-w-0">
          <h2 className={ONB_TITLE}>收进完成</h2>
          <p className="mt-2 text-14 leading-[1.65] text-muted-foreground">
            这些资产从今天起归你一个人管。以后装新工具，来这里分发一次就够。
          </p>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((entry) => (
          <div key={entry.label} className="rounded-md border px-3 py-2.5">
            <div className="text-[22px] font-semibold leading-tight tabular-nums text-foreground">
              {entry.value}
            </div>
            <div className="text-12 text-muted-foreground">{entry.label}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        <Button onClick={() => navigate('/assets')}>去查看资产</Button>
        <Button onClick={() => navigate('/diagnosis')}>去诊断资产</Button>
        <Button onClick={() => navigate('/distribution')}>去分发资产</Button>
      </div>

      <div className="mt-4">
        <button
          type="button"
          onClick={() => navigate('/settings#settings-version')}
          className="text-12 text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
        >
          回退本次写入
        </button>
        <p className="mt-1.5 text-[11px] text-muted-foreground">
          本次写入的条目可逐条回退，入口在系统设置 → 版本与回退。
        </p>
      </div>
    </section>
  );
}
