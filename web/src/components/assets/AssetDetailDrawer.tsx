import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AssetEditor, joinDisplayPath } from '@/components/vault/AssetEditor';
import { DistributionBadge } from '@/components/vault/DistributionBadge';
import { AssetVersionHistory } from './AssetVersionHistory';
import { FUNCTION_LABELS } from '@/components/skills/skill-labels';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast-store';
import { useAssetCategories, pickCategory } from '@/lib/use-asset-categories';
import { distributionsFor, useDistributions } from '@/lib/use-distributions';
import { useEscapeKey } from '@/lib/use-escape-key';
import { ORIGIN_LABELS } from './asset-list-model';
import type {
  AssetDistributionReason,
  AssetListItem,
} from '@/types/api';

interface AssetDetailDrawerProps {
  asset: AssetListItem | null;
  open: boolean;
  onClose: () => void;
  /** Esc 关闭后焦点归还的触发元素（表格行） */
  returnFocusRef?: RefObject<HTMLElement | null>;
}

function formatModified(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function reasonLabel(reason: AssetDistributionReason | null): string {
  if (reason === 'not_selected') return '未选择';
  if (reason === 'unsupported') return '该工具不支持此类别';
  if (reason === 'failed') return '分发失败';
  return '未知';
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
  const [copied, setCopied] = useState(false);
  const [showVersionNote, setShowVersionNote] = useState(false);
  const { categories } = useAssetCategories();
  const distributionsView = useDistributions();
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
    setCopied(false);
    setShowVersionNote(false);
  }, [active, asset?.id]);

  if (!active || asset === null) return null;

  const categoryLabel = pickCategory(categories, asset.category)?.label ?? asset.category;
  const functionLabel =
    asset.category === 'skill' && asset.functionCategory !== null
      ? FUNCTION_LABELS[asset.functionCategory]
      : '—';
  const vaultRoot = vaultRootQuery.data?.root;
  const absolutePath =
    vaultRoot !== undefined && vaultRoot !== ''
      ? joinDisplayPath(vaultRoot, asset.hubPath)
      : asset.hubPath;

  const handleCopy = async (): Promise<void> => {
    try {
      if (navigator.clipboard === undefined) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(absolutePath);
      setCopied(true);
      toast.success('已复制');
    } catch {
      toast.error('复制失败，请手动选择路径');
    }
  };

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
          {/* 左栏：正文 */}
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-5 py-4">
            <section className="space-y-2">
              <h3 className="text-sm font-medium">正文预览</h3>
              {detailQuery.isLoading ? (
                <p className="text-xs text-muted-foreground">正在读取正文…</p>
              ) : detailQuery.data === null || detailQuery.data === undefined ? (
                <p className="text-xs text-muted-foreground">正文暂时无法读取</p>
              ) : (
                <div className="max-h-80 overflow-auto rounded-md border">
                  <AssetEditor
                    asset={{ ...asset, content: detailQuery.data.content }}
                    category={asset.category}
                    mode="view"
                    {...(vaultRoot === undefined ? {} : { vaultRoot })}
                    onClose={onClose}
                    onSave={async () => undefined}
                    showHeader={false}
                    showFooter={false}
                    showDoctor={false}
                  />
                </div>
              )}
            </section>
          </div>

          {/* 右栏：信息窄轨 */}
          <aside className="w-full shrink-0 space-y-5 overflow-y-auto border-t bg-muted/40 p-4 max-lg:max-h-[42%] lg:w-[300px] lg:border-l lg:border-t-0">
            <dl
              data-testid="asset-detail-meta"
              className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-2 text-sm"
            >
              <dt className="text-muted-foreground">类别</dt>
              <dd>{categoryLabel}</dd>
              <dt className="text-muted-foreground">职能</dt>
              <dd>{functionLabel}</dd>
              <dt className="text-muted-foreground">来源</dt>
              <dd>{ORIGIN_LABELS[asset.origin] ?? ORIGIN_LABELS.unknown}</dd>
              <dt className="text-muted-foreground">更新时间</dt>
              <dd>{formatModified(asset.lastModifiedAt)}</dd>
              <dt className="text-muted-foreground">绝对路径</dt>
              <dd className="min-w-0">
                <button
                  type="button"
                  aria-label="复制绝对路径"
                  title="点击复制完整路径"
                  onClick={() => void handleCopy()}
                  className="block w-full break-all whitespace-normal text-left font-mono text-xs text-primary underline-offset-2 hover:underline"
                >
                  {absolutePath}
                </button>
                {copied && (
                  <span role="status" className="mt-1 block text-xs text-success">
                    已复制
                  </span>
                )}
              </dd>
            </dl>

            <section data-testid="asset-detail-distribution" className="space-y-2">
              <h3 className="text-sm font-medium">分发状态</h3>
              <DistributionBadge distributions={distributionsFor(distributionsView, asset.id)} />
              {asset.distribution === null ? (
                <p className="text-xs text-muted-foreground">分发状态暂不可用</p>
              ) : asset.distribution.tools.length === 0 ? (
                <p className="text-xs text-muted-foreground">还没有连接工具</p>
              ) : (
                <ul className="divide-y rounded-md border">
                  {asset.distribution.tools.map((tool) => (
                    <li
                      key={tool.toolId}
                      data-testid={`distribution-row-${tool.toolId}`}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 text-xs"
                    >
                      <span className="truncate">{tool.toolName}</span>
                      <span className={tool.synced ? 'text-success' : 'text-muted-foreground'}>
                        {tool.synced ? '已分发' : reasonLabel(tool.reason)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {asset.distribution?.tools.some((tool) => tool.reason === 'failed') === true && (
                <Link to="/distribution" className="inline-block text-xs text-primary hover:underline">
                  去分发页处理
                </Link>
              )}
              {asset.distribution?.partial === true && (
                <p className="text-xs text-warning">部分工具状态暂不可用，数字可能不完整</p>
              )}
            </section>

            <section className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  aria-expanded={showVersionNote}
                  onClick={() => setShowVersionNote((visible) => !visible)}
                >
                  版本历史
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link to={`/diagnosis?asset=${encodeURIComponent(asset.id)}`}>去诊断</Link>
                </Button>
              </div>
              {showVersionNote && <AssetVersionHistory hubPath={asset.hubPath} />}
            </section>
          </aside>
        </div>
      </aside>
    </div>
  );
}
