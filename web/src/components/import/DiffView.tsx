import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Loader2, AlertCircle, RotateCcw } from 'lucide-react';

/** 工具侧 vs 资产箱（原用法）：hubTargetPath 为库内相对路径 */
interface HubModeProps {
  sourcePath: string;
  hubTargetPath: string;
  leftPath?: never;
  rightPath?: never;
  leftLabel?: string;
  rightLabel?: string;
}

/** 两个绝对路径对比（收纳重名决策台：两个工具各有一版） */
interface PairModeProps {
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