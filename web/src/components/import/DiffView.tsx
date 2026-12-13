import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Loader2, AlertCircle, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';

/** 两侧共用的展示选项 */
interface CommonProps {
  /** columns：定稿原型的两栏逐行对照（收纳重名决策台用）；split：原有左右对齐视图 */
  variant?: 'split' | 'columns';
  leftMeta?: string;
  rightMeta?: string;
}

/** 工具侧 vs 资产箱（原用法）：hubTargetPath 为库内相对路径 */
interface HubModeProps extends CommonProps {
  sourcePath: string;
  hubTargetPath: string;
  leftPath?: never;
  rightPath?: never;
  leftLabel?: string;
  rightLabel?: string;
}

/** 两个绝对路径对比（收纳重名决策台：两个工具各有一版） */
interface PairModeProps extends CommonProps {
  leftPath: string;
  rightPath: string;
  sourcePath?: never;
  hubTargetPath?: never;
  leftLabel?: string;
  rightLabel?: string;
}

type Props = HubModeProps | PairModeProps;

interface DiffLine {
  type: 'same' | 'added' | 'removed' | 'modified-old' | 'modified-new';
  leftNum?: number;
  rightNum?: number;
  leftText: string;
  rightText: string;
}

function computeDiff(sourceLines: string[], hubLines: string[]): DiffLine[] {
  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;

  while (i < sourceLines.length || j < hubLines.length) {
    const srcLine = i < sourceLines.length ? sourceLines[i] : undefined;
    const hubLine = j < hubLines.length ? hubLines[j] : undefined;

    if (srcLine === undefined) {
      result.push({
        type: 'removed',
        rightNum: j + 1,
        leftText: '',
        rightText: hubLine!,
      });
      j++;
    } else if (hubLine === undefined) {
      result.push({
        type: 'added',
        leftNum: i + 1,
        leftText: srcLine,
        rightText: '',
      });
      i++;
    } else if (srcLine === hubLine) {
      result.push({
        type: 'same',
        leftNum: i + 1,
        rightNum: j + 1,
        leftText: srcLine,
        rightText: hubLine,
      });
      i++;
      j++;
    } else {
      const lookAhead = 3;
      let found = false;
      for (let k = 1; k <= lookAhead && i + k < sourceLines.length; k++) {
        if (sourceLines[i + k] === hubLine) {
          for (let a = 0; a < k; a++) {
            result.push({
              type: 'added',
              leftNum: i + a + 1,
              leftText: sourceLines[i + a],
              rightText: '',
            });
          }
          i += k;
          found = true;
          break;
        }
      }
      if (!found) {
        for (let k = 1; k <= lookAhead && j + k < hubLines.length; k++) {
          if (srcLine === hubLines[j + k]) {
            for (let a = 0; a < k; a++) {
              result.push({
                type: 'removed',
                rightNum: j + a + 1,
                leftText: '',
                rightText: hubLines[j + a],
              });
            }
            j += k;
            found = true;
            break;
          }
        }
      }
      if (!found) {
        result.push({
          type: 'modified-old',
          leftNum: i + 1,
          rightNum: j + 1,
          leftText: srcLine,
          rightText: hubLine,
        });
        i++;
        j++;
      }
    }
  }

  return result;
}

function rowClass(type: DiffLine['type'], side: 'left' | 'right'): string {
  const isLeft = side === 'left';
  switch (type) {
    case 'added':
      return isLeft ? 'bg-success-soft' : 'bg-transparent';
    case 'removed':
      return isLeft ? 'bg-transparent' : 'bg-destructive/10';
    case 'modified-old':
    case 'modified-new':
      return 'bg-warning-soft';
    default:
      return '';
  }
}

function indicatorClass(type: DiffLine['type'], side: 'left' | 'right'): string {
  const isLeft = side === 'left';
  switch (type) {
    case 'added':
      return isLeft ? 'text-success font-bold' : 'text-transparent';
    case 'removed':
      return isLeft ? 'text-transparent' : 'text-destructive font-bold';
    case 'modified-old':
    case 'modified-new':
      return 'text-warning font-bold';
    default:
      return 'text-transparent';
  }
}

function lineNumClass(type: DiffLine['type']): string {
  switch (type) {
    case 'added':
      return 'text-success/60';
    case 'removed':
      return 'text-destructive/60';
    case 'modified-old':
    case 'modified-new':
      return 'text-warning/60';
    default:
      return 'text-muted-foreground/40';
  }
}

/** 定稿原型：每栏只预览前 8 行，超出后给「展开全部」 */
const PREVIEW_LINES = 8;

function toLines(content: string): string[] {
  return content.replace(/\r\n/g, '\n').split('\n');
}

/** 本侧独有的行（去掉首尾空白后，另一侧不存在）；空行不算差异 */
function ownFlags(lines: string[], otherLines: string[]): boolean[] {
  const other = new Set(
    otherLines.map((line) => line.trim()).filter((line) => line !== ''),
  );
  return lines.map((line) => line.trim() !== '' && !other.has(line.trim()));
}

/**
 * 定稿原型的差异对照：左右两栏各自列自己的内容，只把本侧独有的行标绿。
 * 不做行号对齐、不统计增删改，避免两份文件差异较大时整屏都是高亮。
 */
function ColumnsDiff({
  leftLabel,
  rightLabel,
  leftMeta,
  rightMeta,
  leftContent,
  rightContent,
  truncated,
}: {
  leftLabel: string;
  rightLabel: string;
  leftMeta: string;
  rightMeta: string;
  leftContent: string;
  rightContent: string;
  truncated: boolean;
}): JSX.Element {
  const [expanded, setExpanded] = useState({ left: false, right: false });
  const columns = [
    { side: 'left' as const, label: leftLabel, meta: leftMeta, content: leftContent },
    { side: 'right' as const, label: rightLabel, meta: rightMeta, content: rightContent },
  ];

  return (
    <div className="mt-1" data-testid="diff-columns">
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <span>差异对比（左右两版逐行对照）</span>
        <span aria-hidden="true" className="h-px flex-1 bg-border/70" />
      </div>
      {truncated && (
        <p className="mt-2 rounded-md bg-warning-soft px-2.5 py-1.5 text-[11px] text-warning">
          内容过长，仅显示截断后的内容
        </p>
      )}
      <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
        {columns.map((column) => {
          const lines = toLines(column.content);
          const otherLines = toLines(
            column.side === 'left' ? rightContent : leftContent,
          );
          const flags = ownFlags(lines, otherLines);
          const open = expanded[column.side];
          // 前 8 行常常是两份文件共有的开头；若差异在更后面，默认从差异处开窗，
          // 保证一打开就能看到高亮，而不是两栏一模一样的前 8 行。
          const firstOwn = flags.indexOf(true);
          const start = open || firstOwn < PREVIEW_LINES ? 0 : Math.max(0, firstOwn - 2);
          const shown = open ? lines : lines.slice(start, start + PREVIEW_LINES);
          return (
            <div
              key={column.side}
              className="min-w-0 overflow-hidden rounded-[9px] border bg-card"
            >
              <div className="flex items-center gap-2 border-b bg-muted/30 px-2.5 py-2 text-12 font-semibold">
                <span className="shrink-0">{column.label}</span>
                <span className="ml-auto min-w-0 truncate font-mono text-[11px] font-normal text-muted-foreground">
                  {column.meta}
                </span>
              </div>
              <div className="py-1 font-mono text-[11.5px] leading-[1.75]">
                {!open && start > 0 && (
                  <div className="px-2.5 py-0.5 text-[10.5px] text-muted-foreground">
                    … 前 {start} 行相同 …
                  </div>
                )}
                {shown.map((line, index) => {
                  const own = flags[start + index] === true;
                  return (
                    <div
                      key={`${column.side}-${index}`}
                      data-diff-line="true"
                      data-diff-own={own ? 'true' : undefined}
                      className={cn(
                        'flex items-start gap-1.5 border-l-2 border-transparent py-px pr-2.5 whitespace-pre-wrap break-words',
                        own
                          ? 'border-success bg-success-soft text-success'
                          : 'text-muted-foreground',
                      )}
                    >
                      <span className="w-[13px] shrink-0 text-center font-sans text-[11px]">
                        {own ? '+' : '\u00A0'}
                      </span>
                      <span className="min-w-0">{line === '' ? '\u00A0' : line}</span>
                    </div>
                  );
                })}
              </div>
              {lines.length > PREVIEW_LINES && (
                <button
                  type="button"
                  onClick={() =>
                    setExpanded((prev) => ({ ...prev, [column.side]: !prev[column.side] }))
                  }
                  className="block w-full border-t px-2.5 py-1.5 text-left text-[10.5px] text-muted-foreground hover:text-foreground"
                >
                  {open ? '收起，仅显示前 8 行' : '内容过长，仅显示前 8 行 · 展开全部'}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DiffView(props: Props) {
  const pair = 'leftPath' in props && props.leftPath !== undefined;
  const hubProps = props as HubModeProps;
  const pairProps = props as PairModeProps;
  const leftLabel = props.leftLabel ?? (pair ? 'A 版' : '工具文件（新内容）');
  const rightLabel = props.rightLabel ?? (pair ? 'B 版' : '库内文件（当前内容）');

  const hubQuery = useQuery({
    queryKey: ['diff', hubProps.sourcePath, hubProps.hubTargetPath],
    queryFn: () => api.getDiff(hubProps.sourcePath, hubProps.hubTargetPath),
    enabled: !pair,
    staleTime: 60_000,
  });
  const pairQuery = useQuery({
    queryKey: ['diff-pair', pairProps.leftPath, pairProps.rightPath],
    queryFn: () => api.getDiffPair(pairProps.leftPath, pairProps.rightPath),
    enabled: pair,
    staleTime: 60_000,
  });

  const isLoading = pair ? pairQuery.isLoading : hubQuery.isLoading;
  const error = pair ? pairQuery.error : hubQuery.error;
  const refetch = pair ? pairQuery.refetch : hubQuery.refetch;

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground py-4 justify-center text-sm">
        <Loader2 className="h-4 w-4 animate-spin" />
        加载差异内容...
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-destructive py-2 text-sm">
        <AlertCircle className="h-4 w-4" />
        <span>差异读取失败：{error instanceof Error ? error.message : String(error)}</span>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-sm text-xs underline underline-offset-4"
          onClick={() => void refetch()}
        >
          <RotateCcw className="h-3 w-3" />
          重试
        </button>
      </div>
    );
  }

  if (pair ? pairQuery.data === undefined : hubQuery.data === undefined) return null;

  const leftContent = pair
    ? (pairQuery.data?.leftContent ?? '')
    : (hubQuery.data?.sourceContent ?? '');
  const rightContent = pair
    ? (pairQuery.data?.rightContent ?? '')
    : (hubQuery.data?.hubContent ?? '');
  const truncated =
    pair && pairQuery.data !== undefined && (pairQuery.data.truncated.left || pairQuery.data.truncated.right)
      ? '内容过长，仅显示截断后的内容'
      : null;

  const sourceLines = leftContent.split('\n');
  const hubLines = rightContent === '' ? [] : rightContent.split('\n');
  const diffLines = computeDiff(sourceLines, hubLines);

  if (diffLines.length === 0) {
    return <div className="text-sm text-muted-foreground py-2">无内容</div>;
  }

  const allSame = diffLines.every((l) => l.type === 'same');
  if (allSame && hubLines.length > 0) {
    return (
      <div className="text-sm text-muted-foreground py-2 flex items-center gap-2">
        <span className="text-success">✓</span>
        内容完全相同，无需合并
      </div>
    );
  }

  if (props.variant === 'columns' && pair) {
    return (
      <ColumnsDiff
        leftLabel={leftLabel}
        rightLabel={rightLabel}
        leftMeta={props.leftMeta ?? `${sourceLines.length} 行`}
        rightMeta={props.rightMeta ?? `${hubLines.length} 行`}
        leftContent={leftContent}
        rightContent={rightContent}
        truncated={truncated !== null}
      />
    );
  }

  const addedCount = diffLines.filter((l) => l.type === 'added').length;
  const removedCount = diffLines.filter((l) => l.type === 'removed').length;
  const modifiedCount = diffLines.filter(
    (l) => l.type === 'modified-old' || l.type === 'modified-new',
  ).length;

  return (
    <div className="border rounded-md overflow-hidden text-xs font-mono select-text">
      {/* 统计栏 */}
      <div className="flex items-center gap-3 px-3 py-1.5 bg-muted/50 border-b text-xs">
        {addedCount > 0 && <span className="text-success">+{addedCount} 新增</span>}
        {removedCount > 0 && <span className="text-destructive">-{removedCount} 删除</span>}
        {modifiedCount > 0 && <span className="text-warning">~{modifiedCount} 修改</span>}
        {addedCount === 0 && removedCount === 0 && modifiedCount === 0 && (
          <span className="text-muted-foreground">无差异</span>
        )}
      </div>
      {/* 表头 */}
      <div className="flex bg-muted">
        <div className="flex-1 px-3 py-1.5 text-info font-medium border-r flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-full bg-info" />
          {leftLabel}
        </div>
        <div className="flex-1 px-3 py-1.5 text-success font-medium flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-full bg-success" />
          {rightLabel}
        </div>
      </div>
      {truncated !== null && (
        <p className="border-b bg-warning-soft px-3 py-1.5 text-[11px] text-warning">{truncated}</p>
      )}
      {/* 行内容 */}
      <div className="max-h-72 overflow-y-auto">
        {diffLines.map((line, idx) => (
          <div key={idx} className="flex leading-5">
            {/* 左侧：工具文件 */}
            <div className={`flex-1 flex min-w-0 ${rowClass(line.type, 'left')}`}>
              <span className={`w-10 shrink-0 text-right pr-1.5 select-none text-xs ${lineNumClass(line.type)}`}>
                {line.leftNum ?? ''}
              </span>
              <span className={`w-5 shrink-0 text-center select-none ${indicatorClass(line.type, 'left')}`}>
                {line.type === 'added' && line.leftText ? '+' : line.type === 'modified-old' ? '~' : line.type === 'modified-new' ? '~' : ' '}
              </span>
              <span className="whitespace-pre overflow-x-auto pr-2">{line.leftText || '\u00A0'}</span>
            </div>
            {/* 右侧：Hub 文件 */}
            <div className={`flex-1 flex min-w-0 border-l ${rowClass(line.type, 'right')}`}>
              <span className={`w-10 shrink-0 text-right pr-1.5 select-none text-xs ${lineNumClass(line.type)}`}>
                {line.rightNum ?? ''}
              </span>
              <span className={`w-5 shrink-0 text-center select-none ${indicatorClass(line.type, 'right')}`}>
                {line.type === 'removed' && line.rightText ? '-' : line.type === 'modified-old' ? '~' : line.type === 'modified-new' ? '~' : ' '}
              </span>
              <span className="whitespace-pre overflow-x-auto pr-2">{line.rightText || '\u00A0'}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}