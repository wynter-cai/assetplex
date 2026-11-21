/**
 * 诊断设置底栏（redesign-identity-workbench T11 / T19）
 *
 * 成本说明独占一行；操作组保持单行，空间不足时整组换行。
 */

import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import type { PromptPreviewResponse } from '@/types/api';

interface DiagnosisFooterProps {
  preview: PromptPreviewResponse | null;
  aiConfigured: boolean;
  canRun: boolean;
  onPreview: () => void;
  onRun: () => void;
}

export function DiagnosisFooter({
  preview,
  aiConfigured,
  canRun,
  onPreview,
  onRun,
}: DiagnosisFooterProps): JSX.Element {
  return (
    <div className="flex shrink-0 flex-col gap-2 border-t bg-muted/20 px-5 py-3">
      <div className="text-12 text-muted-foreground" data-testid="diagnosis-cost">
        {preview === null
          ? '正在计算本次发送量…'
          : aiConfigured
            ? `将发送 ${preview.sentChars.toLocaleString()} 字 到 ${preview.model} · 调用 1 次`
            : '本次仅静态检查 · 不调用模型'}
        {!aiConfigured && preview !== null && (
          <Link to="/settings" className="ml-2 text-primary hover:underline">
            去配置 AI
          </Link>
        )}
      </div>
      <div className="flex flex-nowrap items-center gap-3">
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-auto shrink-0 whitespace-nowrap p-0 text-12"
          onClick={onPreview}
        >
          规则与偏好
        </Button>
        <Button
          type="button"
          size="sm"
          className="ml-auto shrink-0 whitespace-nowrap"
          disabled={!canRun}
          onClick={onRun}
        >
          立即诊断
        </Button>
      </div>
    </div>
  );
}
