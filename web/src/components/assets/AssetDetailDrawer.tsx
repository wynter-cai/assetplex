import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AssetDetailContent } from './AssetDetailContent';
import { AssetDetailMeta } from './AssetDetailMeta';
import { FUNCTION_LABELS } from '@/components/skills/skill-labels';
import { api } from '@/lib/api';
import { useAssetCategories, pickCategory } from '@/lib/use-asset-categories';
import { useEscapeKey } from '@/lib/use-escape-key';
import type { AssetListItem } from '@/types/api';

interface AssetDetailDrawerProps {
  asset: AssetListItem | null;
  open: boolean;
  onClose: () => void;
  /** Esc 关闭后焦点归还的触发元素（表格行） */
  returnFocusRef?: RefObject<HTMLElement | null>;
}

/** hubPath 的最后一段即正文文件名（skills/weekly/SKILL.md → SKILL.md） */
function basename(hubPath: string): string {
  const segments = hubPath.split('/').filter((segment) => segment !== '');
  return segments.length === 0 ? hubPath : segments[segments.length - 1];
}

/**
 * 资产详情抽屉（redesign-asset-lifecycle T12，版本历史 P2 落地 T18）
 *
 * spec D6/E1/E3：基础信息、正文预览、逐工具分发状态、版本历史（列出版本并可回退，I2）、
 * 「去诊断」跳转与可复制的绝对路径。E2 的「抽屉内应用建议」仍不实现。
 */
export function AssetDetailDrawer({
  asset,
  open,
  onClose,
  returnFocusRef,
}: AssetDetailDrawerProps): JSX.Element | null {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const { categories } = useAssetCategories();
  const active = open && asset !== null;

  const detailQuery = useQuery({
    queryKey: ['asset', asset?.id],
    queryFn: () => (asset ? api.getAsset(asset.id) : Promise.resolve(null)),
    enabled: active && asset !== null,
  });
  const vaultRootQuery = useQuery({
    queryKey: ['vault-root'],
    queryFn: api.getVaultRoot,
    staleTime: 60_000,
    enabled: active,
  });

  useEscapeKey(active, onClose, returnFocusRef === undefined ? undefined : { returnFocusRef });

  useEffect(() => {
    if (!active) return;
    closeRef.current?.focus();
  }, [active, asset?.id]);

  if (!active || asset === null) return null;

  const categoryLabel = pickCategory(categories, asset.category)?.label ?? asset.category;
  const functionLabel =
    asset.category === 'skill' && asset.functionCategory !== null
      ? FUNCTION_LABELS[asset.functionCategory]
      : '—';
  const vaultRoot = vaultRootQuery.data?.root;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-6"
      data-testid="asset-detail-overlay"
    >
      <div className="absolute inset-0 bg-foreground/30" aria-hidden="true" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="资产详情"
        className="relative z-10 flex h-[88vh] w-[min(1120px,92vw)] flex-col overflow-hidden rounded-xl border bg-background shadow-2xl max-lg:h-[94vh] max-lg:w-full"
      >
        <header className="flex shrink-0 items-start justify-between gap-4 border-b px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-16 font-semibold">{asset.name}</h2>
            <p className="mt-1 text-12 text-muted-foreground">{categoryLabel}</p>
          </div>
          <Button
            ref={closeRef}
            variant="ghost"
            size="sm"
            className="h-8 w-8 shrink-0 p-0"
            aria-label="关闭详情"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* 左栏：正文（滚动由 AssetDetailContent 内部承担） */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {detailQuery.isLoading ? (
              <p className="px-5 py-4 text-xs text-muted-foreground">正在读取正文…</p>
            ) : detailQuery.data === null || detailQuery.data === undefined ? (
              <p className="px-5 py-4 text-xs text-muted-foreground">正文暂时无法读取</p>
            ) : (
              <AssetDetailContent
                content={detailQuery.data.content}
                fileName={basename(asset.hubPath)}
              />
            )}
          </div>

          {/* 右栏：信息窄轨 */}
          <aside className="w-full shrink-0 space-y-5 overflow-y-auto border-t bg-muted/40 p-4 max-lg:max-h-[42%] lg:w-[300px] lg:border-l lg:border-t-0">
            <AssetDetailMeta
              asset={asset}
              categoryLabel={categoryLabel}
              functionLabel={functionLabel}
              {...(vaultRoot === undefined ? {} : { vaultRoot })}
            />
            <Button asChild variant="outline" size="sm" className="w-full">
              <Link to={`/diagnosis?asset=${encodeURIComponent(asset.id)}`}>去诊断</Link>
            </Button>
          </aside>
        </div>
      </aside>
    </div>
  );
}
