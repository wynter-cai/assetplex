/**
 * 收纳页底部行动条（refine-intake-v2 T5，spec 01 Scenario 5 / 9）
 *
 * 任何一步都有可点的前进行动，长页面滚动时保持可见；
 * 第 2 步左侧始终留一个「跳过，直接进入资产库」的出口；第 3 步写入中禁用「上一步」。
 */

import { Button } from '@/components/ui/button';

export function IntakeActionBar({
  step,
  status,
  primaryLabel,
  onPrimary,
  primaryDisabled = false,
  waitText,
  onBack,
  backDisabled = false,
  backHint,
  showSkipLink = false,
  onSkipToAssets,
}: {
  step: number;
  status: string;
  /** null = 暂不提供主按钮，用 waitText 说明原因 */
  primaryLabel: string | null;
  onPrimary: () => void;
  primaryDisabled?: boolean;
  waitText?: string;
  onBack: () => void;
  backDisabled?: boolean;
  backHint?: string;
  showSkipLink?: boolean;
  onSkipToAssets: () => void;
}): JSX.Element {
  return (
    <div
      data-testid="intake-action-bar"
      className="sticky bottom-0 z-10 -mx-4 -mb-4 mt-6 border-t bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:-mb-6 sm:px-6"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {step > 1 && (
          <Button
            variant="outline"
            size="sm"
            onClick={onBack}
            disabled={backDisabled}
            title={backDisabled ? backHint : undefined}
          >
            上一步
          </Button>
        )}

        {showSkipLink && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <button
              type="button"
              onClick={onSkipToAssets}
              className="rounded-sm text-12 text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
            >
              跳过，直接进入资产库
            </button>
            <span className="text-[11px] text-muted-foreground">
              原文件不会被删除，可随时保留各工具自己的版本
            </span>
          </div>
        )}

        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-3">
          <span className="text-12 text-muted-foreground" aria-live="polite">
            {status}
          </span>
          {primaryLabel === null ? (
            <span className="text-12 text-muted-foreground">{waitText ?? ''}</span>
          ) : (
            <Button onClick={onPrimary} disabled={primaryDisabled}>
              {primaryLabel}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
