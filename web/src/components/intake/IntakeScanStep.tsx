/**
 * 收纳第 1 步 · 盘点（refine-intake-v2 T5，spec 01 Scenario 1 / 11）
 *
 * 与新手引导盘点屏同构：眉题 + 标题 + 一句说明 + 配置目录卡 + 汇总条。
 * 进入即开始只读读取，不要求先点按钮；失败就地给原因与重试。
 */

import { Button } from '@/components/ui/button';
import { ScanProgressCard, ScanSummaryBar } from '@/components/scan/ScanProgress';
import { ONB_TITLE, OnbHeader } from '@/components/onboarding/ScreenFrame';
import type { OnboardingToolSummary, ToolInventory } from '@/types/api';

export function IntakeScanStep({
  tools,
  inventories,
  error,
  onRetry,
}: {
  tools: OnboardingToolSummary[];
  /** null = 正在读取 */
  inventories: ToolInventory[] | null;
  error: string;
  onRetry: () => void;
}): JSX.Element {
  return (
    <section data-testid="intake-step-scan">
      <OnbHeader
        eyebrow="第 1 步 · 盘点"
        title={<h2 className={ONB_TITLE}>正在读取本机工具</h2>}
        description="只读取各工具的配置目录，不改动任何文件。"
      />

      <ScanProgressCard className="mt-6" tools={tools} inventories={inventories} />

      {error !== '' && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-destructive/20 bg-destructive/5 px-3.5 py-2.5">
          <p className="min-w-0 flex-1 text-13 text-destructive" role="alert">
            盘点失败：{error}
          </p>
          <Button size="sm" variant="outline" onClick={onRetry}>
            重新盘点
          </Button>
        </div>
      )}

      {inventories !== null && <ScanSummaryBar className="mt-4" inventories={inventories} />}
    </section>
  );
}
