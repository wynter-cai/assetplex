/**
 * 重名决策台（refine-intake-v2 T6，spec 02）
 *
 * 一组 = 同一目标路径的多份副本。内容一致的不进这里（结果步已自动合并折叠）；
 * 进到这里的都是内容有差异的，因此给副本清单 + 逐行对照 + 四档结论：
 * 保留某版 / 合并（唯一入口，内部按类型分流）/ 两版都留 / 跳过这组。
 *
 * 信任边界：AI 草案在用户点「以此为准」之前不产生任何写入计划。
 */

import { useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { DiffView } from '@/components/import/DiffView';
import { isArbitrableCategory } from '@/components/import/ArbitrationPanel';
import { mergeKindLabel, mergePlanFor } from '@/lib/merge-plan';
import { suffixedPath, type ConflictChoice, type ConflictGroup, type ItemRow } from '@/lib/intake-plan';
import type { OnboardingInsightCopy } from '@/types/api';

export interface DecisionOutcome {
  choice: ConflictChoice;
  /** keep / merge 时选中的那一版 */
  keptKey?: string;
  /** 用户确认过的合并草案（未确认则不传，落盘走机械合并） */
  mergeDraft?: string;
  /** 两版都留：rowKey -> 最终库内路径 */
  renames?: Map<string, string>;
}

type MergeStage = 'idle' | 'confirm' | 'asking' | 'draft';

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** 默认改名结果：原名-工具后缀.扩展名，同组内自动避让 */
function defaultRenames(group: ConflictGroup): Map<string, string> {
  const taken = new Set<string>();
  const result = new Map<string, string>();
  for (const row of group.versions) {
    result.set(row.key, suffixedPath(row.item, taken));
  }
  return result;
}

export function ConflictDecision({
  group,
  displayNameOf,
  copies,
  choice,
  keptKey,
  draft,
  onDecide,
}: {
  group: ConflictGroup;
  displayNameOf: (tool: string) => string;
  copies?: OnboardingInsightCopy[];
  choice?: ConflictChoice;
  keptKey?: string;
  draft?: string;
  onDecide: (outcome: DecisionOutcome) => void;
}): JSX.Element {
  const [showDiff, setShowDiff] = useState(false);
  const [pair, setPair] = useState<[number, number]>([0, group.versions.length > 1 ? 1 : 0]);
  const [stage, setStage] = useState<MergeStage>('idle');
  const [draftText, setDraftText] = useState('');
  const [rationale, setRationale] = useState('');
  const [mergeNote, setMergeNote] = useState('');
  const [renames, setRenames] = useState<Map<string, string>>(() => defaultRenames(group));
  const [showBoth, setShowBoth] = useState(false);

  const binary = group.versions.some((row) => row.item.binary);
  const mergeKind = mergePlanFor(group.category, group.key);
  const left = group.versions[pair[0]];
  const right = group.versions[pair[1]];
  const copyOf = (row: ItemRow): OnboardingInsightCopy | undefined =>
    copies?.find((copy) => copy.path === row.item.absolutePath);

  const pickMerge = (): void => {
    setMergeNote('');
    if (mergeKind === 'rule') {
      onDecide({ choice: 'merge', keptKey: left?.key ?? group.versions[0]?.key });
      setMergeNote(`程序合并：${group.category === 'mcp' ? 'MCP 配置按结构合并' : '配置文件按结构合并'}，避免改坏格式`);
      return;
    }
    setStage('confirm');
  };

  const askModel = async (): Promise<void> => {
    if (left === undefined || right === undefined) return;
    setStage('asking');
    const category = isArbitrableCategory(group.category) ? group.category : 'rule';
    try {
      const result = await api.arbitrate({
        category,
        leftPath: left.item.absolutePath,
        rightPath: right.item.absolutePath,
        leftLabel: displayNameOf(left.item.tool),
        rightLabel: displayNameOf(right.item.tool),
      });
      if (result.decision === 'merge' && result.mergedContent !== undefined) {
        setDraftText(result.mergedContent);
        setRationale(result.rationale);
        setStage('draft');
        return;
      }
      onDecide({ choice: 'merge', keptKey: left.key });
      setStage('idle');
      setMergeNote(`模型这次没给出可用结果（${result.decision}），已改用程序合并`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      onDecide({ choice: 'merge', keptKey: left.key });
      setStage('idle');
      setMergeNote(
        message.includes('配置')
          ? '模型未配置，本次为程序合并'
          : `模型这次没给出可用结果，已改用程序合并（${message}）`,
      );
    }
  };

  const verdict =
    choice === 'keep'
      ? `已保留 ${keptKey === undefined ? '' : displayNameOf(group.versions.find((row) => row.key === keptKey)?.item.tool ?? '')}（覆盖箱内同名，旧版已存快照）`
      : choice === 'merge'
        ? draft === undefined
          ? '已合并：本次为程序合并，写入 1 项 · 旧版已存快照'
          : '已合并：草案已确认，写入 1 项 · 旧版已存快照'
        : choice === 'both'
          ? '两版都留：已分别改名，各收进一份，不覆盖'
          : choice === 'skip'
            ? '本次跳过'
            : '';

  return (
    <div className="space-y-3 px-4 pb-3" data-testid={`conflict-decision-${group.key}`}>
      <ul className="space-y-1">
        {group.versions.map((row) => {
          const copy = copyOf(row);
          return (
            <li
              key={row.key}
              className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-12 text-muted-foreground"
            >
              <span className="font-medium text-foreground">{displayNameOf(row.item.tool)}</span>
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[11px]',
                  copy?.contentHash !== undefined
                    ? 'bg-primary/10 text-primary'
                    : 'bg-muted text-muted-foreground',
                )}
              >
                {copy?.contentHash !== undefined
                  ? `版本 ${copy.contentHash.slice(0, 6)}`
                  : '版本未读取'}
              </span>
              <span className="tabular-nums">
                {formatSize(copy?.size ?? row.item.size)} · {formatDate(copy?.modified ?? row.item.modified)}
              </span>
              <span className="w-full truncate font-mono text-[11px]">{row.item.absolutePath}</span>
            </li>
          );
        })}
      </ul>

      {binary ? (
        <p className="text-12 text-muted-foreground">图片/二进制，无法逐行合并。</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setShowDiff((value) => !value)}>
            {showDiff ? '收起差异' : '查看差异'}
          </Button>
          {group.versions.length > 2 && (
            <label className="flex items-center gap-1 text-12 text-muted-foreground">
              对照组
              <select
                aria-label="对照组"
                className="h-8 rounded-md border bg-background px-2 text-12"
                value={`${pair[0]}-${pair[1]}`}
                onChange={(event) => {
                  const [a, b] = event.target.value.split('-').map(Number);
                  const next: [number, number] = [a, b];
                  setPair(next);
                }}
              >
                {group.versions.map((row, index) =>
                  group.versions.map((other, otherIndex) =>
                    index < otherIndex ? (
                      <option
                        key={`${index}-${otherIndex}`}
                        value={`${index}-${otherIndex}`}
                      >
                        {displayNameOf(row.item.tool)} ↔ {displayNameOf(other.item.tool)}
                      </option>
                    ) : null,
                  ),
                )}
              </select>
            </label>
          )}
        </div>
      )}

      {showDiff && !binary && left !== undefined && right !== undefined && (
        <DiffView
          variant="columns"
          leftPath={left.item.absolutePath}
          rightPath={right.item.absolutePath}
          leftLabel={displayNameOf(left.item.tool)}
          rightLabel={displayNameOf(right.item.tool)}
          leftMeta={left.item.relativePath}
          rightMeta={right.item.relativePath}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={pickMerge}>
          <Sparkles className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          合并
        </Button>
        {group.versions.map((row) => (
          <Button
            key={row.key}
            size="sm"
            variant="outline"
            onClick={() => onDecide({ choice: 'keep', keptKey: row.key })}
          >
            {displayNameOf(row.item.tool).endsWith('版')
              ? `保留 ${displayNameOf(row.item.tool)}`
              : `保留 ${displayNameOf(row.item.tool)} 版`}
          </Button>
        ))}
        <Button size="sm" variant="ghost" onClick={() => onDecide({ choice: 'skip' })}>
          跳过这组
        </Button>
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        合并：文本类交给模型起草，配置类由程序按结构合并 · 未配置模型时自动用程序合并
      </p>

      {stage === 'confirm' && (
        <div className="rounded-md border border-info/30 bg-info-soft/40 px-3 py-2 text-12">
          <p className="text-foreground">将调用 1 次模型起草合并内容，确认后才发起。</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void askModel()}>
              继续合并
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setStage('idle')}>
              取消
            </Button>
          </div>
        </div>
      )}

      {stage === 'asking' && (
        <p className="flex items-center gap-2 text-12 text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          正在让模型起草合并内容…
        </p>
      )}

      {stage === 'draft' && (
        <div className="space-y-2">
          <p className="text-12 text-muted-foreground">
            合并后内容（未落盘）· {mergeKindLabel('ai')}
          </p>
          {rationale !== '' && (
            <p className="text-[11px] leading-relaxed text-muted-foreground" data-testid="merge-rationale">
              模型理由：{rationale}
            </p>
          )}
          <Textarea
            aria-label="合并后内容（未落盘）"
            value={draftText}
            onChange={(event) => setDraftText(event.target.value)}
            rows={8}
            className="font-mono text-12"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => {
                onDecide({
                  choice: 'merge',
                  keptKey: left?.key,
                  mergeDraft: draftText,
                });
                setStage('idle');
              }}
            >
              以此为准
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setStage('idle')}>
              取消
            </Button>
          </div>
        </div>
      )}

      {mergeNote !== '' && <p className="text-[11px] text-warning">{mergeNote}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="rounded-sm text-12 text-muted-foreground underline underline-offset-4 hover:text-foreground"
          onClick={() => setShowBoth((value) => !value)}
        >
          两版都留（改名后都收进来）
        </button>
      </div>

      {showBoth && (
        <div className="space-y-2 rounded-md border bg-muted/20 px-3 py-2">
          {group.versions.map((row) => (
            <label key={row.key} className="flex flex-wrap items-center gap-2 text-12">
              <span className="w-24 shrink-0 text-muted-foreground">
                {displayNameOf(row.item.tool)}
              </span>
              <input
                aria-label={`${displayNameOf(row.item.tool)} 最终文件名`}
                className="min-w-0 flex-1 rounded-md border bg-background px-2 py-1 font-mono text-[11px]"
                value={renames.get(row.key) ?? ''}
                onChange={(event) => {
                  const next = new Map(renames);
                  next.set(row.key, event.target.value);
                  setRenames(next);
                }}
              />
              {renames.get(row.key) === undefined && (
                <span className="text-destructive">文件名不能为空</span>
              )}
            </label>
          ))}
          <Button
            size="sm"
            onClick={() => {
              onDecide({ choice: 'both', renames: new Map(renames) });
              setShowBoth(false);
            }}
          >
            两版都留
          </Button>
        </div>
      )}

      {verdict !== '' && <p className="text-12 text-success">{verdict}</p>}
      {draft !== undefined && choice === 'merge' && (
        <p className="text-[11px] text-muted-foreground">草案已确认，落盘时以确认后的内容为准。</p>
      )}
    </div>
  );
}
