/**
 * 资产详情右栏（refine-asset-view-detail）
 *
 * 四段自上而下：诊断摘要（唯一带强调边框）、基本信息、分发（默认折叠）、版本历史（默认折叠）。
 * 容器（宽度、左侧边框、muted 背景）由父级抽屉提供，本组件只负责内部排版。
 *
 * spec 口径：诊断摘要复用「上次结论 + 是否过期 + 会不会花钱」的人话文案，
 * 分发与版本历史只在展开后才读数据，避免打开详情就发一串请求。
 */

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { joinDisplayPath } from '@/components/vault/AssetEditor';
import { DistributionBadge } from '@/components/vault/DistributionBadge';
import {
  OVERALL_LABEL,
  STALE_REASON_LABEL,
  overallVariant,
  relativeTime,
} from '@/components/doctor/DiagnosisSummaryBar';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast-store';
import { useAssetCategories } from '@/lib/use-asset-categories';
import { distributionsFor, useDistributions } from '@/lib/use-distributions';
import { AssetVersionHistory } from './AssetVersionHistory';
import { ORIGIN_LABELS, doctorSupportOf } from './asset-list-model';
import type {
  AssetDistributionReason,
  AssetListItem,
  DoctorAssetKind,
  DoctorSummaryResponse,
} from '@/types/api';

export interface AssetDetailMetaProps {
  asset: AssetListItem;
  /** 已算好的类别标签，如「技能 · 文档写作」 */
  categoryLabel: string;
  /** 已算好的九职能标签，非技能为 '—' */
  functionLabel: string;
  /** 资产库根目录；未就绪时传 undefined，只显示相对路径 */
  vaultRoot?: string;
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

/** 诊断摘要的人话口径，与诊断页摘要栏同源 */
function diagnosisStateText(
  summary: DoctorSummaryResponse | null,
  loading: boolean,
  unavailable: boolean,
): string {
  if (loading) return '读取上次诊断…';
  if (unavailable) return '摘要暂不可用，不影响查看正文';
  if (summary === null || (summary.state === 'never' && summary.available !== false)) {
    return '还没有诊断过这个资产';
  }
  if (summary.state === 'valid') return '结果有效（不会调用模型）';
  return `上次结果，已过期（${summary.staleReasons.map((reason) => STALE_REASON_LABEL[reason]).join(' / ')}）`;
}

export function AssetDetailMeta(props: AssetDetailMetaProps): JSX.Element {
  const { asset, categoryLabel, functionLabel, vaultRoot } = props;
  const [copied, setCopied] = useState(false);
  const [distOpen, setDistOpen] = useState(false);
  const [verOpen, setVerOpen] = useState(false);

  const { categories } = useAssetCategories();
  const distributionsView = useDistributions();

  // 类别声明 doctorSupported=false（或不在医生闭集）时不发请求，只说明暂不支持
  const doctorSupport = doctorSupportOf(asset.category, categories);
  const kind = doctorSupport?.kind ?? null;
  const supported = doctorSupport?.supported === true;
  const summaryQuery = useQuery({
    queryKey: ['doctor-summary', kind, asset.hubPath],
    queryFn: () =>
      api.getDoctorSummary({ kind: kind as DoctorAssetKind, hubRelativePath: asset.hubPath }),
    enabled: supported,
    retry: false,
  });
  const summary = summaryQuery.data ?? null;
  const lastRun = summary?.lastRun ?? null;
  const stateText = diagnosisStateText(
    summary,
    summaryQuery.isLoading,
    summaryQuery.isError || summary?.available === false,
  );
  // 卡片内是多段行内文案，必须 flex-col 才能各占一行（prototype 的 .diag-card 即列布局）
  const diagnosisCardClass =
    lastRun?.overall === 'healthy'
      ? 'flex flex-col gap-1.5 rounded-md border border-success/35 bg-card p-3'
      : 'flex flex-col gap-1.5 rounded-md border border-warning/35 bg-card p-3';

  // 切换资产时清掉「已复制」，避免把上一个资产的复制结果带过来
  useEffect(() => {
    setCopied(false);
  }, [asset.id]);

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
    <div className="space-y-4">
      {/* A. 诊断摘要：右栏唯一带强调边框的区块，置顶 */}
      {!supported ? (
        <div className="rounded-md border border-border bg-card p-3">
          <p className="text-xs text-muted-foreground">该类别暂不支持诊断</p>
        </div>
      ) : (
        <div data-testid="asset-detail-diagnosis" className={diagnosisCardClass}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-12 font-semibold text-muted-foreground">诊断</span>
            {lastRun !== null && (
              <Badge variant={overallVariant(lastRun.overall)}>
                {OVERALL_LABEL[lastRun.overall]}
              </Badge>
            )}
          </div>
          {lastRun !== null && (
            <span className="text-13">
              <b>{lastRun.issueCount}</b> 个问题 · 高 {lastRun.highSeverityCount} · 可修复{' '}
              {lastRun.fixableCount}
            </span>
          )}
          <span className="text-xs text-muted-foreground">{stateText}</span>
          {lastRun !== null && lastRun.generatedAt !== '' && (
            <span className="text-xs text-muted-foreground">
              上次 {relativeTime(lastRun.generatedAt)}
            </span>
          )}
          {summary !== null && summary.willCallModel && (
            <span className="text-xs text-muted-foreground">本次诊断会调用 1 次模型</span>
          )}
        </div>
      )}

      {/* B. 基本信息 */}
      <div>
        <div className="text-12 font-semibold text-muted-foreground">基本信息</div>
        <dl
          data-testid="asset-detail-meta"
          className="mt-2 grid grid-cols-[auto,1fr] gap-x-3 gap-y-2 text-12"
        >
          <dt className="text-muted-foreground">类别</dt>
          <dd>{categoryLabel}</dd>
          <dt className="text-muted-foreground">职能</dt>
          <dd>{functionLabel}</dd>
          <dt className="text-muted-foreground">来源</dt>
          <dd>{ORIGIN_LABELS[asset.origin] ?? ORIGIN_LABELS.unknown}</dd>
          <dt className="text-muted-foreground">更新时间</dt>
          <dd>{formatModified(asset.lastModifiedAt)}</dd>
          <dt className="text-muted-foreground">路径</dt>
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
      </div>

      {/* C. 分发：默认折叠，整块可点 */}
      <div>
        <button
          type="button"
          aria-expanded={distOpen}
          onClick={() => setDistOpen((open) => !open)}
          className="flex w-full items-center gap-2 border-t py-2.5 text-left text-12"
        >
          <span className="font-medium text-muted-foreground">分发</span>
          <span className="ml-auto text-muted-foreground">
            {asset.distribution === null
              ? '分发状态暂不可用'
              : `${asset.distribution.synced}/${asset.distribution.total} 已分发`}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`h-3 w-3 shrink-0 text-muted-foreground transition-transform ${distOpen ? 'rotate-180' : ''}`}
          />
        </button>
        {distOpen && (
          <section data-testid="asset-detail-distribution" className="space-y-2 pb-2">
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
            <p className="text-xs text-muted-foreground">分发是诊断之后的事，这里只做只读记录。</p>
          </section>
        )}
      </div>

      {/* D. 版本历史：默认折叠，展开后才请求版本接口 */}
      <div>
        <button
          type="button"
          aria-expanded={verOpen}
          onClick={() => setVerOpen((open) => !open)}
          className="flex w-full items-center gap-2 border-t py-2.5 text-left text-12"
        >
          <span className="font-medium text-muted-foreground">版本历史</span>
          <span className="ml-auto text-muted-foreground">{verOpen ? '收起' : '查看'}</span>
          <ChevronDown
            aria-hidden="true"
            className={`h-3 w-3 shrink-0 text-muted-foreground transition-transform ${verOpen ? 'rotate-180' : ''}`}
          />
        </button>
        {verOpen && (
          <div className="pb-2">
            <AssetVersionHistory hubPath={asset.hubPath} enabled={verOpen} />
          </div>
        )}
      </div>
    </div>
  );
}
