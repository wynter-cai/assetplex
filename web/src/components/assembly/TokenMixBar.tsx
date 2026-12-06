/**
 * 常驻 token 构成条（refine-ux-p0-p2 T2）
 *
 * 只统计能估算的常驻层，宽度按各层 tokens 占每轮固定开销的比例。
 * 无法估算的层不参与绘制，合计说明由摘要区统一给出。
 */

import type { AssemblyLayer } from '@/types/api';

const numberFormat = new Intl.NumberFormat('zh-CN');

const PALETTE = ['#3b82f6', '#8b5cf6', '#22c55e', '#f59e0b', '#ec4899', '#14b8a6'];

export function TokenMixBar({
  layers,
  totalAlwaysTokens,
}: {
  layers: AssemblyLayer[];
  totalAlwaysTokens: number;
}): JSX.Element | null {
  const segments = layers
    .filter((layer) => layer.mode === 'always' && layer.tokens !== null)
    .map((layer, index) => ({
      key: layer.key,
      label: layer.label,
      tokens: layer.tokens ?? 0,
      color: PALETTE[index % PALETTE.length],
    }));
  const estimated = segments.reduce((sum, segment) => sum + segment.tokens, 0);
  const total = totalAlwaysTokens > 0 ? totalAlwaysTokens : estimated;
  if (segments.length === 0 || total <= 0) return null;

  return (
    <div data-testid="token-mix" className="mt-3 border-t border-border/60 pt-3">
      <div className="flex h-2 overflow-hidden rounded-full bg-muted">
        {segments.map((segment) => (
          <span
            key={segment.key}
            data-testid={`token-mix-${segment.key}`}
            style={{ width: `${(segment.tokens / total) * 100}%`, backgroundColor: segment.color }}
          />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {segments.map((segment) => (
          <span key={segment.key} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-2 w-2 rounded-full"
              style={{ backgroundColor: segment.color }}
            />
            {segment.label} {numberFormat.format(segment.tokens)}
          </span>
        ))}
      </div>
    </div>
  );
}
