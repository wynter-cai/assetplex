/**
 * 装配层卡片（refine-ux-p0-p2 T2，spec 02）
 *
 * 标题行常显层名、条目数、模式徽标与 tokens；点击标题行展开/收起。
 * 折叠时只保留一行；支持层默认只显示前 5 条，其余折叠为「还有 N 条」。
 * 能力目录层展开时额外渲染常驻 token 构成条。
 */

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { AssemblyItem, AssemblyLayer } from '@/types/api';
import { TokenMixBar } from './TokenMixBar';

const numberFormat = new Intl.NumberFormat('zh-CN');
const ITEM_PREVIEW = 5;

interface AssemblyLayerCardProps {
  layer: AssemblyLayer;
  order: number;
  open: boolean;
  onToggle: () => void;
  totalAlwaysTokens: number;
  /** 全部层：能力目录层展开时画 token 构成条 */
  layers: AssemblyLayer[];
  onSelect?: (item: AssemblyItem) => void;
}

function supportReason(layer: AssemblyLayer): string {
  if (layer.support === 'unknown') return layer.reason ?? '该工具未提供此层信息';
  return layer.reason ?? '该工具不支持此层';
}

function tokenLabel(layer: AssemblyLayer, totalAlwaysTokens: number): string {
  if (layer.tokens === null) return '— · 无法估算';
  const base = `≈ ${numberFormat.format(layer.tokens)} tokens`;
  if (layer.mode !== 'always' || totalAlwaysTokens <= 0) return `${base} · 估算`;
  const share = ((layer.tokens / totalAlwaysTokens) * 100).toFixed(1);
  return `${base} · ${share}%`;
}

export function AssemblyLayerCard({
  layer,
  order,
  open,
  onToggle,
  totalAlwaysTokens,
  layers,
  onSelect,
}: AssemblyLayerCardProps): JSX.Element {
  const [showAll, setShowAll] = useState(false);
  const supported = layer.support === 'supported';
  const unknown = layer.support === 'unknown';
  const cloudMemory = layer.key === 'memory' && supported && layer.reason?.includes('云端记忆') === true;
  const countLabel = unknown ? '条目数未知' : `${layer.count} 条`;
  const hiddenItems = Math.max(0, layer.items.length - ITEM_PREVIEW);
  const visibleItems = showAll ? layer.items : layer.items.slice(0, ITEM_PREVIEW);

  const header = (
    <>
      <span
        aria-hidden="true"
        className="absolute -left-[37px] top-4 z-10 flex h-6 w-6 items-center justify-center rounded-full border bg-background text-[11px] font-semibold text-muted-foreground sm:-left-[45px]"
      >
        {order}
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
        <span aria-hidden="true" className="text-muted-foreground">
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </span>
        <h2 id={`assembly-layer-title-${layer.key}`} className="text-sm font-semibold">
          {layer.label}
        </h2>
        <span className="text-xs text-muted-foreground">{countLabel}</span>
        <Badge
          variant="outline"
          className={cn(
            'font-medium',
            layer.mode === 'always'
              ? 'border-warning/20 bg-warning-soft text-warning'
              : 'bg-success-soft text-success',
          )}
        >
          {layer.mode === 'always' ? '常驻 · 每轮都付费' : '按需 · 触发时才加载'}
        </Badge>
        {!supported && (
          <Badge variant="secondary" className="font-medium">
            {unknown ? '未知' : '不支持'}
          </Badge>
        )}
        <span className="w-full font-mono text-xs text-muted-foreground sm:ml-auto sm:w-auto">
          {tokenLabel(layer, totalAlwaysTokens)}
        </span>
      </div>
    </>
  );

  return (
    <article
      id={`assembly-layer-${layer.key}`}
      data-testid={`assembly-layer-${layer.key}`}
      data-layer-key={layer.key}
      data-support={layer.support}
      aria-labelledby={`assembly-layer-title-${layer.key}`}
      className={cn(
        'min-w-0 rounded-lg border bg-card p-4 shadow-sm transition-shadow sm:p-5',
        supported ? 'hover:border-border/80' : 'bg-muted/30 opacity-60',
      )}
    >
      {supported ? (
        <div
          role="button"
          tabIndex={0}
          aria-expanded={open}
          aria-controls={`assembly-layer-body-${layer.key}`}
          onClick={onToggle}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              onToggle();
            }
          }}
          className="relative flex min-w-0 cursor-pointer items-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {header}
        </div>
      ) : (
        <div className="relative flex min-w-0 items-center">{header}</div>
      )}

      {!supported && <p className="mt-3 text-xs text-muted-foreground">{supportReason(layer)}</p>}

      {cloudMemory && (
        <div className="mt-3 rounded-md border border-warning/30 bg-warning-soft/50 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-xs font-medium text-warning">云端记忆，本机不可读取</strong>
            <Badge variant="outline" className="border-warning/30 font-medium text-warning">
              不可接管
            </Badge>
          </div>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            云端来源未计入本机 token 合计；同层文件型记忆仍可查看。
          </p>
        </div>
      )}

      {supported && open && (
        <div id={`assembly-layer-body-${layer.key}`}>
          {layer.key === 'catalog' && (
            <TokenMixBar layers={layers} totalAlwaysTokens={totalAlwaysTokens} />
          )}

          {layer.items.length > 0 && (
            <div className="mt-3 border-t border-border/60">
              {visibleItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect?.(item)}
                  className="flex w-full min-w-0 items-start gap-2.5 border-b border-border/50 py-2.5 text-left last:border-b-0 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/60" />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[13px] font-medium">{item.name}</span>
                    <span className="mt-1 flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                      <span className="break-words">{item.category}</span>
                      {item.path !== undefined && <span className="min-w-0 break-all">{item.path}</span>}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                    {item.tokens === null ? '—' : `≈ ${numberFormat.format(item.tokens)}`}
                  </span>
                </button>
              ))}
              {hiddenItems > 0 && !showAll && (
                <button
                  type="button"
                  className="w-full py-2 text-left text-xs text-primary"
                  onClick={() => setShowAll(true)}
                >
                  还有 {hiddenItems} 条
                </button>
              )}
            </div>
          )}

          {layer.items.length === 0 && (
            <p className="mt-3 border-t border-border/60 pt-3 text-xs text-muted-foreground">
              此层暂无条目
            </p>
          )}
        </div>
      )}
    </article>
  );
}
