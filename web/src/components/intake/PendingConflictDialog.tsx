/**
 * 未决重名拦截弹窗（refine-intake-v2 T5，spec 01 Scenario 6）
 *
 * 点「收进」前若还有内容有差异、没决定的重名组，必须显式确认：
 * 回去先处理 / 跳过这些继续收进 / 取消。不允许静默跳过而不告知。
 */

import { Button } from '@/components/ui/button';

export function PendingConflictDialog({
  open,
  names,
  nothingToCollect = false,
  onFix,
  onSkip,
  onGoAssets,
  onCancel,
}: {
  open: boolean;
  /** 未决组名（最多列 5 条，其余折叠为一句） */
  names: string[];
  /** 本次没有可收进的新资产：此时「跳过继续」无处可去，改为引导去处理/去资产库 */
  nothingToCollect?: boolean;
  onFix: () => void;
  onSkip: () => void;
  onGoAssets: () => void;
  onCancel: () => void;
}): JSX.Element | null {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pending-conflict-title"
    >
      <button
        type="button"
        aria-label="关闭"
        className="absolute inset-0 bg-black/40"
        onClick={onCancel}
      />
      <div className="relative w-full max-w-[440px] rounded-lg border bg-card p-5 shadow-lg">
        <h2 id="pending-conflict-title" className="text-16 font-semibold">
          还有 {names.length} 组重名没决定
        </h2>
        <p className="mt-2 text-13 leading-relaxed text-muted-foreground">
          {nothingToCollect
            ? '本次没有可收进的新资产，这几组决定之后才会写入资产库。'
            : '这几组这次会跳过，资产箱里的同名文件保持不动。'}
        </p>
        <ul className="mt-3 space-y-1 rounded-md bg-muted/40 px-3 py-2">
          {names.slice(0, 5).map((name) => (
            <li key={name} className="truncate text-12 text-foreground">
              {name}
            </li>
          ))}
          {names.length > 5 && (
            <li className="text-12 text-muted-foreground">另有 {names.length - 5} 组</li>
          )}
        </ul>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button onClick={onFix}>{nothingToCollect ? '去处理第 1 组' : '回去先处理'}</Button>
          {nothingToCollect ? (
            <Button variant="outline" onClick={onGoAssets}>
              去查看资产
            </Button>
          ) : (
            <Button variant="outline" onClick={onSkip}>
              跳过这些，继续收进
            </Button>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="ml-auto text-12 text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            取消
          </button>
        </div>
      </div>
    </div>
  );
}
