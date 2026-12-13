/**
 * 结果步（refine-intake-v2 T5，spec 01 Scenario 2–5 / 10）
 *
 * 开场三件套 + 两栏：左「资产构成」固定六行，右「同一份资产在多处维护」。
 * 所有数字来自真实扫描；不编造体积与时间，不把「多处维护」写成错误。
 */

import { CheckCircle2 } from 'lucide-react';
import { AssetCompositionCard } from './AssetCompositionCard';
import { CollectPreview } from './CollectPreview';
import { MultiCopyList } from './MultiCopyList';
import type { DecisionOutcome } from './ConflictDecision';
import { ONB_TITLE } from '@/components/onboarding/ScreenFrame';
import type { ConflictChoice, ConflictGroup } from '@/lib/intake-plan';
import type {
  ImportItem,
  OnboardingInsightCopy,
  OnboardingInsightGroup,
  ToolInventory,
} from '@/types/api';

export function IntakeResultStep({
  inventories,
  groups,
  consistentGroups,
  coverage,
  mismatchedCount,
  alreadyByTool,
  choices,
  kept,
  drafts,
  copiesFor,
  displayNameOf,
  focusKey,
  planned,
  bulkSkippedCount = 0,
  onSkipAll,
  onUndoSkipAll,
  onDecide,
  onReset,
}: {
  inventories: ToolInventory[];
  groups: ConflictGroup[];
  consistentGroups: ConflictGroup[];
  coverage: OnboardingInsightGroup[];
  mismatchedCount: number;
  alreadyByTool: Array<{ tool: string; count: number }>;
  choices: Map<string, ConflictChoice>;
  kept: Map<string, string>;
  drafts: Map<string, string>;
  copiesFor: (group: ConflictGroup) => OnboardingInsightCopy[] | undefined;
  displayNameOf: (tool: string) => string;
  focusKey: string | null;
  /** 本次将要写入的条目（只读展示用） */
  planned: ImportItem[];
  /** 「全部跳过」一次性跳过的组数 */
  bulkSkippedCount?: number;
  onSkipAll?: () => void;
  onUndoSkipAll?: () => void;
  onDecide: (group: ConflictGroup, outcome: DecisionOutcome) => void;
  onReset: (group: ConflictGroup) => void;
}): JSX.Element {
  const installed = inventories.filter((tool) => tool.installed);
  const total = installed.reduce((sum, tool) => sum + tool.items.length, 0);

  return (
    <section data-testid="intake-step-result" className="space-y-6">
      <header className="max-w-[720px]">
        <h2 className={ONB_TITLE}>
          盘点完成，你有 <span className="tabular-nums text-primary">{total}</span> 个资产
        </h2>
        {total > 0 && (
          <p className="mt-2.5 text-14 leading-[1.65] text-muted-foreground">
            这些资产分布在 {installed.length} 个工具里，此前没有任何一处能看到全貌。
          </p>
        )}
      </header>

      {total === 0 ? (
        <div className="rounded-lg border border-dashed bg-card px-6 py-10 text-center">
          <p className="text-14 font-medium">没有检测到可收进的资产</p>
          <p className="mx-auto mt-2 max-w-[420px] text-12 leading-relaxed text-muted-foreground">
            可以先去使用 AI 工具积累配置，之后再回来盘点。
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
          <AssetCompositionCard inventories={inventories} />
          <MultiCopyList
            groups={groups}
            consistentGroups={consistentGroups}
            coverage={coverage}
            mismatchedCount={mismatchedCount}
            alreadyByTool={alreadyByTool}
            choices={choices}
            kept={kept}
            drafts={drafts}
            copiesFor={copiesFor}
            displayNameOf={displayNameOf}
            focusKey={focusKey}
            bulkSkippedCount={bulkSkippedCount}
            onSkipAll={onSkipAll}
            onUndoSkipAll={onUndoSkipAll}
            onDecide={onDecide}
            onReset={onReset}
          />
        </div>
      )}

      {total > 0 && <CollectPreview items={planned} />}

      {total > 0 && (
        <p className="flex items-start gap-2 text-12 leading-relaxed text-muted-foreground">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
          收进后资产库里只有一份统一来源，之后改一次就能分发到所有工具；原文件不会被删除。
        </p>
      )}
    </section>
  );
}
