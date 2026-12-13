import { useState } from 'react';
import { Markdown, stripFrontmatter } from '@/components/common/Markdown';

export interface AssetDetailContentProps {
  /** 资产正文原文（含 frontmatter） */
  content: string;
  /** 正文来源文件名，如 SKILL.md */
  fileName: string;
}

/** 正文展示方式：阅读（渲染 Markdown）/ 源码（等宽原文） */
type ViewMode = 'read' | 'source';

const MODES: ReadonlyArray<{ value: ViewMode; label: string }> = [
  { value: 'read', label: '阅读' },
  { value: 'source', label: '源码' },
];

function modeClass(selected: boolean): string {
  return selected
    ? 'px-3 py-1 text-12 bg-muted font-medium text-foreground'
    : 'px-3 py-1 text-12 text-muted-foreground';
}

/**
 * 资产详情左栏正文（spec refine-asset-view-detail）：
 * 顶部一行固定展示阅读/源码切换与「文件名 · 字数」，正文区独立滚动。
 */
export function AssetDetailContent({ content, fileName }: AssetDetailContentProps): JSX.Element {
  const [mode, setMode] = useState<ViewMode>('read');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b px-5 py-3">
        <div
          role="group"
          aria-label="阅读方式"
          className="inline-flex overflow-hidden rounded-md border"
        >
          {MODES.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={mode === item.value}
              onClick={() => setMode(item.value)}
              className={modeClass(mode === item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="text-12 text-muted-foreground">
          {fileName} · {content.length.toLocaleString('zh-CN')} 字
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {mode === 'read' ? (
          <Markdown content={stripFrontmatter(content)} />
        ) : (
          <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed">
            {content}
          </pre>
        )}
      </div>
    </div>
  );
}
