import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { AssemblyItem, AssemblyLayer } from '@/types/api';

const numberFormat = new Intl.NumberFormat('zh-CN');

interface AssemblyLayerCardProps {
  layer: AssemblyLayer;
  order: number;
  onSelect?: (item: AssemblyItem) => void;
}

function layerTokens(tokens: number | null): string {
  return tokens === null ? '— · 无法估算' : `≈ ${numberFormat.format(tokens)} tokens · 估算`;
}

function supportReason(layer: AssemblyLayer): string {
  if (layer.support === 'unknown') return layer.reason ?? '该工具未提供此层信息';
  return layer.reason ?? '该工具不支持此层';
}

export function AssemblyLayerCard({
  layer,
  order,
  onSelect,
}: AssemblyLayerCardProps): JSX.Element {
  const supported = layer.support === 'supported';
  const unknown = layer.support === 'unknown';
  const cloudMemory = layer.key === 'memory' && supported && layer.reason?.includes('云端记忆') === true;
  const countLabel = unknown ? '条目数未知' : `${layer.count} 条`;

  return (
    <article
      data-testid={`assembly-layer-${layer.key}`}
      data-layer-key={layer.key}
      data-support={layer.support}
      aria-labelledby={`assembly-layer-title-${layer.key}`}
      className={cn(
        'min-w-0 rounded-lg border bg-card p-4 shadow-sm transition-shadow sm:p-5',
        supported ? 'hover:border-border/80' : 'bg-muted/30 opacity-60',
      )}
    >
      <span
        aria-hidden="true"
        className="absolute -left-[37px] top-4 z-10 flex h-6 w-6 items-center justify-center rounded-full border bg-background text-[11px] font-semibold text-muted-foreground sm:-left-[45px]"
      >
        {order}
      </span>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id={`assembly-layer-title-${layer.key}`} className="text-sm font-semibold">
          {layer.label}
        </h2>
        <span className="text-xs text-muted-foreground">{countLabel}</span>
        <Badge
          variant="outline"
          className={cn(
            'font-medium',
            layer.mode === 'always' ? 'border-warning/20 bg-warning-soft text-warning' : 'bg-success-soft text-success',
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
          {layerTokens(layer.tokens)}
        </span>
      </div>

      {!supported && <p className="mt-3 text-xs text-muted-foreground">{supportReason(layer)}</p>}

      {cloudMemory && (
        <div className="mt-3 rounded-md border border-warning/30 bg-warning-soft/50 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-xs font-medium text-warning">云端记忆，本机不可读取</strong>
            <Badge variant="outline" className="border-warning/30 font-medium text-warning">不可接管</Badge>
          </div>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            云端来源未计入本机 token 合计；同层文件型记忆仍可查看。
          </p>
        </div>
      )}

      {supported && layer.items.length > 0 && (
        <div className="mt-3 border-t border-border/60">
          {layer.items.map((item) => (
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
        </div>
      )}

      {supported && layer.items.length === 0 && (
        <p className="mt-3 border-t border-border/60 pt-3 text-xs text-muted-foreground">此层暂无条目</p>
      )}
    </article>
  );
}
