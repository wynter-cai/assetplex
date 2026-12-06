/**
 * 诊断抽屉（redesign-identity-workbench T11/T12）
 *
 * 三阶段：设置 → 运行 → 结果。底栏常驻；设置阶段成本行独占一行，
 * 结果阶段「全选 / 全部忽略 / 已选 / 采纳」保持单行。
 */

import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { toast } from '@/lib/toast-store';
import { api } from '@/lib/api';
import { mergeDiagnosisConfig } from '@/lib/identity-prefs';
import { useIdentityDiagnosis, useIdentityWriteActions } from '@/lib/use-identity-workbench';
import type {
  ApplySuggestionsResponse,
  DiagnosisConfig,
  DiagnosisConfigDefaults,
  DiagnosisRunResult,
  IdentityDoc,
} from '@/types/api';
import { DiagnosisSetup } from './DiagnosisSetup';
import { DiagnosisFooter } from './DiagnosisFooter';
import { DiagnosisRunning } from './DiagnosisRunning';
import { PromptPreviewDialog } from './PromptPreviewDialog';
import { SuggestionList } from './SuggestionList';

interface DiagnosisDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  doc: IdentityDoc;
  defaults: DiagnosisConfigDefaults | undefined;
  defaultsLoading: boolean;
  defaultsError: string | null;
  savedConfig: DiagnosisConfig | null;
  onConfigPersist: (config: DiagnosisConfig) => void;
  onApplied: (result: ApplySuggestionsResponse, remaining: DiagnosisRunResult['suggestions']) => void;
  onRunComplete: (result: DiagnosisRunResult) => void;
  onDistribute: () => void;
  /** 无 patch 的静态建议：关闭抽屉并进入编辑 */
  onEditDoc: () => void;
}

export function DiagnosisDrawer({
  open,
  onOpenChange,
  doc,
  defaults,
  defaultsLoading,
  defaultsError,
  savedConfig,
  onConfigPersist,
  onApplied,
  onRunComplete,
  onDistribute,
  onEditDoc,
}: DiagnosisDrawerProps): JSX.Element {
  const [config, setConfig] = useState<DiagnosisConfig | null>(null);
  const [phase, setPhase] = useState<'setup' | 'running' | 'result'>('setup');
  const [result, setResult] = useState<DiagnosisRunResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [ignored, setIgnored] = useState<Set<string>>(new Set());
  const [previewOpen, setPreviewOpen] = useState(false);
  const [expandToken, setExpandToken] = useState(0);
  const [focusToken, setFocusToken] = useState(0);

  const { preview, run: runDiagnosis } = useIdentityDiagnosis();
  const { apply } = useIdentityWriteActions();

  useEffect(() => {
    if (!open || defaults === undefined) return;
    setConfig((current) => current ?? mergeDiagnosisConfig(defaults, savedConfig));
  }, [open, defaults, savedConfig]);

  useEffect(() => {
    if (!open) {
      setPhase('setup');
      setResult(null);
      setRunError(null);
      setSelected(new Set());
      setIgnored(new Set());
      setPreviewOpen(false);
    }
  }, [open]);

  // 成本行实时：配置变化后零成本预览（不调模型、不计费）
  useEffect(() => {
    if (!open || config === null) return;
    const timer = window.setTimeout(() => {
      preview.mutate(config);
    }, 350);
    return () => window.clearTimeout(timer);
    // preview.mutate 引用稳定，不参与依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, config]);

  const visibleSuggestions = useMemo(
    () => (result?.suggestions ?? []).filter((item) => !ignored.has(item.id)),
    [result, ignored],
  );
  const previewData = preview.data ?? null;
  const aiConfigured = previewData !== null && previewData.model !== '';
  const preferenceInvalid = config !== null && config.preference.length > 600;

  const persist = (next: DiagnosisConfig): void => {
    setConfig(next);
    onConfigPersist(next);
  };

  const handleRun = (): void => {
    if (config === null) return;
    setRunError(null);
    setPhase('running');
    runDiagnosis.mutate(
      { hubPath: doc.hubPath, config },
      {
        onSuccess: (data) => {
          setResult(data);
          setSelected(new Set());
          setIgnored(new Set());
          setPhase('result');
          onRunComplete(data);
        },
        onError: (error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          setRunError(message);
          setPhase('setup');
          toast.error('诊断失败', { description: message });
        },
      },
    );
  };

  const handleApply = (): void => {
    if (result === null) return;
    apply.mutate(
      {
        hubPath: doc.hubPath,
        reportId: result.reportId,
        suggestionIds: Array.from(selected),
      },
      {
        onSuccess: (data) =>
          onApplied(
            data,
            result.suggestions.filter(
              (item) => !data.applied.includes(item.id) && !ignored.has(item.id),
            ),
          ),
        onError: (error: unknown) => {
          toast.error('采纳失败', {
            description: error instanceof Error ? error.message : String(error),
          });
        },
      },
    );
  };

  const handleIgnorePermanent = (suggestionId: string): void => {
    const suggestion = result?.suggestions.find((item) => item.id === suggestionId);
    if (suggestion === undefined) return;
    void api
      .ignoreDiagnosisFinding({
        kind: 'identity',
        hubRelativePath: doc.hubPath,
        ruleId: suggestion.ruleId,
      })
      .then(() => toast.success('已永久忽略', { description: `${suggestion.ruleId} 后续不再提示` }))
      .catch((error: unknown) =>
        toast.error('忽略失败', { description: error instanceof Error ? error.message : String(error) }),
      );
    setIgnored((prev) => new Set(prev).add(suggestionId));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="inset-y-0 left-auto right-0 flex h-full w-[min(660px,96vw)] max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-l p-0">
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle className="text-16">AI 深度诊断</DialogTitle>
          <DialogDescription className="text-12">
            {doc.hubPath} · 先确认规则与要求，再调用模型
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {phase === 'running' && (
            <DiagnosisRunning
              aiConfigured={aiConfigured}
              model={previewData?.model ?? ''}
              sentChars={previewData === null ? null : previewData.sentChars}
            />
          )}

          {phase === 'setup' && (
            <>
              {defaultsLoading && <p className="text-13 text-muted-foreground">正在加载规则配置…</p>}
              {defaultsError !== null && <p className="text-13 text-destructive">{defaultsError}</p>}
              {runError !== null && (
                <p className="mb-3 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-13 text-destructive">
                  {runError}
                </p>
              )}
              {defaults !== undefined && config !== null && (
                <DiagnosisSetup
                  doc={{
                    hubPath: doc.hubPath,
                    currentVersion: doc.currentVersion,
                    lines: doc.lines,
                    chars: doc.chars,
                  }}
                  defaults={defaults}
                  config={config}
                  onChange={persist}
                  expandRulesToken={expandToken}
                  focusPrefToken={focusToken}
                />
              )}
            </>
          )}

          {phase === 'result' && result !== null && (
            <SuggestionList
              suggestions={visibleSuggestions}
              selected={selected}
              onToggle={(id, checked) =>
                setSelected((prev) => {
                  const next = new Set(prev);
                  if (checked) next.add(id);
                  else next.delete(id);
                  return next;
                })
              }
              onToggleAll={() =>
                setSelected((prev) => {
                  const applicable = visibleSuggestions.filter((item) => item.patch !== undefined);
                  const allSelected =
                    applicable.length > 0 && applicable.every((item) => prev.has(item.id));
                  return allSelected ? new Set() : new Set(applicable.map((item) => item.id));
                })
              }
              onIgnore={(id) => setIgnored((prev) => new Set(prev).add(id))}
              onIgnorePermanent={handleIgnorePermanent}
              onIgnoreAll={() => {
                setIgnored(new Set(visibleSuggestions.map((item) => item.id)));
                toast.info('已全部忽略本次建议', { description: '诊断结论仍保留在历史' });
              }}
              onApply={handleApply}
              onEdit={() => {
                onOpenChange(false);
                onEditDoc();
              }}
              applying={apply.isPending}
              notice={
                result.mechanicalOnly
                  ? result.disclosure.model === ''
                    ? '本次只跑了静态规则，语义未评估。配置 AI 后可补做。'
                    : '已配置 AI，但本次语义检查未完成（可能超时或调用失败），当前只含静态结论。'
                  : null
              }
              aiConfigured={result.disclosure.model !== ''}
              provenance={
                result.mechanicalOnly
                  ? null
                  : {
                      model: result.disclosure.model,
                      sentChars: result.disclosure.sentChars,
                      cached: result.disclosure.cached,
                      generatedAt: result.disclosure.generatedAt,
                    }
              }
              skippedCount={result.skippedRuleIds.length}
            />
          )}
        </div>

        {phase === 'setup' && (
          <DiagnosisFooter
            preview={previewData}
            aiConfigured={aiConfigured}
            canRun={config !== null && defaults !== undefined && !preferenceInvalid}
            onPreview={() => setPreviewOpen(true)}
            onRun={handleRun}
          />
        )}

        {phase === 'result' && (
          <div className="flex shrink-0 flex-wrap items-center gap-3 border-t bg-muted/20 px-5 py-3">
            <p className="text-12 text-muted-foreground">
              v{doc.currentVersion} 已保存在资产箱；分发后才分发到 AI 工具
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ml-auto shrink-0"
              data-testid="diagnosis-distribute"
              onClick={() => {
                onOpenChange(false);
                onDistribute();
              }}
            >
              去分发
            </Button>
          </div>
        )}

        <PromptPreviewDialog
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          preview={previewData}
          loading={preview.isPending}
          error={preview.isError ? (preview.error instanceof Error ? preview.error.message : '预览失败') : null}
          onEditRules={() => {
            setPreviewOpen(false);
            setExpandToken((token) => token + 1);
          }}
          onEditPreference={() => {
            setPreviewOpen(false);
            setFocusToken((token) => token + 1);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
