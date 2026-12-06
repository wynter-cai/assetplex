/**
 * 设置页「模型」组下的两个折叠区（refine-ux-p0-p2 T7，spec 05）
 *
 * 身份学习与技能市场不再各占一个导航孤岛，收进模型组的折叠区；
 * 表单与保存逻辑保持原样。
 */

import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { toolDisplayList, toolIdFromDisplay } from '@/components/connections/tool-display';
import type { HubConfig } from '@/types/api';

function FoldSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}): JSX.Element {
  return (
    <details className="rounded-lg border bg-card">
      <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium">{title}</summary>
      <div className="border-t px-4 py-4">{children}</div>
    </details>
  );
}

export function ModelAdvancedCards({
  draft,
  onPatchIdentity,
  onPatchMarketplace,
}: {
  draft: HubConfig;
  onPatchIdentity: (patch: Partial<HubConfig['identity']>) => void;
  onPatchMarketplace: (patch: Partial<HubConfig['marketplace']>) => void;
}): JSX.Element {
  return (
    <div className="space-y-3">
      <FoldSection title="身份学习">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="autolearn">自动学习</Label>
            <Switch
              id="autolearn"
              checked={draft.identity.profileAutoLearn}
              onCheckedChange={(v) => onPatchIdentity({ profileAutoLearn: v })}
            />
          </div>
          <div>
            <Label>学习间隔（小时）</Label>
            <Input
              type="number"
              value={draft.identity.learnIntervalHours}
              onChange={(e) => onPatchIdentity({ learnIntervalHours: parseInt(e.target.value, 10) || 0 })}
            />
          </div>
          <div>
            <Label>最大事实数</Label>
            <Input
              type="number"
              value={draft.identity.learnMaxFacts}
              onChange={(e) => onPatchIdentity({ learnMaxFacts: parseInt(e.target.value, 10) || 0 })}
            />
          </div>
          <div>
            <Label htmlFor="learn-sources">学习来源</Label>
            <Input
              id="learn-sources"
              value={toolDisplayList(draft.identity.learnSources)}
              onChange={(e) =>
                onPatchIdentity({
                  learnSources: e.target.value
                    .split(/[,，、]/)
                    .map(toolIdFromDisplay)
                    .filter(Boolean),
                })
              }
            />
            <p className="mt-1 text-xs text-muted-foreground">
              可填工具显示名（如 TRAE 中国版、Claude Code），多个用逗号或顿号分隔
            </p>
          </div>
        </div>
      </FoldSection>

      <FoldSection title="技能市场">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="mkt">启用</Label>
            <Switch
              id="mkt"
              checked={draft.marketplace.enabled}
              onCheckedChange={(v) => onPatchMarketplace({ enabled: v })}
            />
          </div>
          <div>
            <Label>缓存 TTL（小时）</Label>
            <Input
              type="number"
              value={draft.marketplace.cacheTtlHours}
              onChange={(e) =>
                onPatchMarketplace({ cacheTtlHours: parseInt(e.target.value, 10) || 0 })
              }
            />
          </div>
          <div className="md:col-span-2">
            <Label>市场源</Label>
            <Textarea
              value={draft.marketplace.sources.join('\n')}
              onChange={(e) =>
                onPatchMarketplace({
                  sources: e.target.value
                    .split('\n')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="font-mono text-xs"
            />
          </div>
        </div>
      </FoldSection>
    </div>
  );
}
