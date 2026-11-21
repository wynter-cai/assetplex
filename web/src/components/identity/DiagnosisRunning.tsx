/**
 * 诊断进行中（redesign-identity-workbench T11/T15）
 *
 * 模型调用没有流式进度，这里只给真实可感知的信息：正在调用的模型、
 * 已用时、预计时长与超时后的降级约定，避免用户误以为界面卡死。
 */

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

interface DiagnosisRunningProps {
  aiConfigured: boolean;
  model: string;
  sentChars: number | null;
}

export function DiagnosisRunning({ aiConfigured, model, sentChars }: DiagnosisRunningProps): JSX.Element {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="flex flex-col items-center gap-3 py-12 text-center">
      <Loader2 className="h-6 w-6 animate-spin text-primary" />
      <h3 className="text-16 font-medium">正在诊断身份档案</h3>
      <p className="text-13 text-muted-foreground">
        静态规则已开始 · 已用时 {elapsed}s
      </p>

      <div className="mt-1 h-1.5 w-56 overflow-hidden rounded-full bg-muted">
        <div className="h-full w-1/2 animate-pulse rounded-full bg-primary" />
      </div>

      <ol className="mt-2 space-y-1 text-left text-13">
        <li className="text-muted-foreground">① 静态规则检查</li>
        <li>
          ② {aiConfigured ? `AI 语义检查（${model}）` : 'AI 语义检查（未配置，跳过）'}
        </li>
      </ol>

      <p className="max-w-sm text-12 text-muted-foreground">
        {aiConfigured
          ? `本次将发送 ${sentChars === null ? '若干' : sentChars.toLocaleString()} 字；通常 10–30 秒，请勿关闭。超时会保留静态结论。`
          : '未配置 AI，只跑静态规则，通常几秒内完成。'}
      </p>
    </div>
  );
}
