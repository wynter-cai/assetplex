/**
 * 提示词预览弹层（redesign-identity-workbench T11 / spec 3.5）
 *
 * 只展示可改的 L1 / L2；平台固定层不出现。预览零成本，不调模型。
 */

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import type { PromptPreviewResponse, PromptSegment } from '@/types/api';

const LAYER_LABEL: Record<PromptSegment['layer'], string> = {
  L0: '平台底座',
  L1: '规则',
  L2: '诊断偏好',
  DOC: '身份正文',
};

interface PromptPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preview: PromptPreviewResponse | null;
  loading: boolean;
  error: string | null;
  onEditRules: () => void;
  onEditPreference: () => void;
}

export function PromptPreviewDialog({
  open,
  onOpenChange,
  preview,
  loading,
  error,
  onEditRules,
  onEditPreference,
}: PromptPreviewDialogProps): JSX.Element {
  // 只展示可改的两层：L0 与 DOC 不在界面暴露
  const segments = (preview?.segments ?? []).filter(
    (segment) => segment.layer === 'L1' || segment.layer === 'L2',
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-16">本次将发送的提示词</DialogTitle>
          <DialogDescription className="text-12">
            预览不调用模型、不计费；只展示可改的两层，平台固定规则随版本升级、不在界面暴露。
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[56vh] space-y-2.5 overflow-y-auto">
          {loading && <p className="text-13 text-muted-foreground">正在拼装预览…</p>}
          {error !== null && <p className="text-13 text-destructive">{error}</p>}
          {!loading && error === null && segments.length === 0 && (
            <p className="text-13 text-muted-foreground">没有可预览的内容</p>
          )}
          {segments.map((segment) => (
            <div key={segment.layer} className="overflow-hidden rounded-md border">
              <div className="flex items-center gap-2 border-b bg-muted/40 px-3 py-1.5 text-12">
                <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-12 text-primary">
                  {segment.layer}
                </span>
                <span>{LAYER_LABEL[segment.layer]}（{segment.label}）</span>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="ml-auto h-auto p-0 text-12"
                  onClick={segment.layer === 'L1' ? onEditRules : onEditPreference}
                >
                  编辑
                </Button>
              </div>
              <pre className="max-h-52 overflow-auto whitespace-pre-wrap px-3 py-2.5 font-mono text-12 leading-relaxed text-foreground">
                {segment.text}
              </pre>
            </div>
          ))}
          <p className="text-12 text-muted-foreground">
            平台固定的判定边界与输出格式随版本升级，不在界面展示。
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-3">
          <span className="mr-auto text-12 text-muted-foreground">
            {preview === null
              ? '尚未拼装'
              : `${preview.sentChars.toLocaleString()} 字 · ${preview.model || '静态检查'} · ${preview.fullDocument ? '发送全文' : '按节截断'}`}
          </span>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            好
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
