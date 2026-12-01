/**
 * 应用前 diff 预览（redesign-asset-lifecycle T17，spec G3）
 *
 * 一屏确认时展示「库内当前版本 → 草案」的行级差异：只有看过 diff、
 * 显式点击确认才写入。复用 text-diff 的 LCS 行级对比与身份工作台的配色口径。
 */

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { diffLines, diffSummary, type DiffLine } from '@/lib/text-diff';

const TONE: Record<DiffLine['type'], string> = {
  same: 'text-muted-foreground',
  add: 'bg-emerald-500/10 text-emerald-700',
  del: 'bg-destructive/10 text-destructive',
};

const SIGN: Record<DiffLine['type'], string> = {
  same: ' ',
  add: '+',
  del: '-',
};

export interface DiffPreviewProps {
  hubRelativePath: string;
  /** 待写入的草案内容（确认前只读展示，不写库） */
  nextContent: string;
}

export function DiffPreview({ hubRelativePath, nextContent }: DiffPreviewProps): JSX.Element {
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'ok'; original: string } | { kind: 'error' }>({
    kind: 'loading',
  });

  useEffect(() => {
    let alive = true;
    api
      .readFile(hubRelativePath)
      .then((file) => {
        if (alive) setState({ kind: 'ok', original: file.content });
      })
      .catch(() => {
        if (alive) setState({ kind: 'error' });
      });
    return () => {
      alive = false;
    };
  }, [hubRelativePath]);

  if (state.kind === 'loading') {
    return (
      <div data-testid="apply-diff">
        <p className="text-xs font-medium mb-1">应用前 diff（库内当前版本 → 草案）</p>
        <p className="text-xs text-muted-foreground">正在读取库内当前版本…</p>
      </div>
    );
  }
  if (state.kind === 'error') {
    return (
      <div data-testid="apply-diff">
        <p className="text-xs font-medium mb-1">应用前 diff（库内当前版本 → 草案）</p>
        <p className="text-xs text-muted-foreground">（无法读取库内当前版本，diff 暂不可用）</p>
      </div>
    );
  }

  const lines = diffLines(state.original, nextContent);
  const summary = diffSummary(lines);
  return (
    <div data-testid="apply-diff" className="space-y-1">
      <p className="text-xs font-medium">
        应用前 diff（库内当前版本 → 草案）· 新增 {summary.added} 行 / 删除 {summary.removed} 行
      </p>
      <pre className="max-h-60 overflow-auto rounded bg-muted/30 p-2 font-mono text-[11px] leading-relaxed">
        {lines.map((line, index) => (
          <div key={index} className={`whitespace-pre-wrap rounded px-1 ${TONE[line.type]}`}>
            {SIGN[line.type]} {line.text === '' ? ' ' : line.text}
          </div>
        ))}
      </pre>
    </div>
  );
}
