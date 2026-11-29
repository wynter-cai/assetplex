/**
 * 身份工作台（redesign-identity-workbench T9-T14 / T17-T18）
 *
 * 单例入口：页头（唯一主按钮）+ 正文 + 右栏状态；诊断、历史、分发各自弹层。
 * 行为口径见 `设计文档/changes/redesign-identity-workbench/specs/identity-workbench.spec.md`。
 */

import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast-store';
import {
  deriveHealth,
  describeHealth,
  nextAction,
  outdatedToolsText,
  type LastDiagnosis,
} from '@/lib/identity-status';
import { loadDiagnosisPrefs, loadLastDiagnosis, saveDiagnosisPrefs, saveLastDiagnosis } from '@/lib/identity-prefs';
import {
  identityKeys,
  isMissingDoc,
  useDiagnosisDefaults,
  useDistributionOverview,
  useIdentityDoc,
  useIdentityVersions,
  useIdentityWriteActions,
} from '@/lib/use-identity-workbench';
import type { ApplySuggestionsResponse, DiagnosisRunResult, DiagnosisSuggestion } from '@/types/api';
import { IdentityHeader } from '@/components/identity/IdentityHeader';
import { IdentityStates } from '@/components/identity/IdentityStates';
import { IdentityDocPanel } from '@/components/identity/IdentityDocPanel';
import { IdentityRail } from '@/components/identity/IdentityRail';
import { DiagnosisDrawer } from '@/components/identity/DiagnosisDrawer';
import { VersionHistoryDialog } from '@/components/identity/VersionHistoryDialog';
import { DistributeDialog } from '@/components/identity/DistributeDialog';
import { ApplyDiffDialog } from '@/components/identity/ApplyDiffDialog';

const BLANK_PROFILE = [
  '# 身份档案',
  '',
  '## 我是谁',
  '- 职能：',
  '- 不是：',
  '',
  '## 我为谁工作',
  '- 受众：',
  '',
  '## 我怎么说',
  '- 语言与称呼：',
  '- 结构：先结论，后论据',
  '',
  '## 我不做什么',
  '- ',
  '',
].join('\n');

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function overallOf(remaining: DiagnosisSuggestion[]): LastDiagnosis['overall'] {
  if (remaining.some((item) => item.severity === 'high')) return 'at-risk';
  if (remaining.length > 0) return 'needs-attention';
  return 'healthy';
}

export default function IdentityWorkbench(): JSX.Element {
  const queryClient = useQueryClient();
  const docQuery = useIdentityDoc();
  const doc = docQuery.data;
  const versionsQuery = useIdentityVersions(doc !== undefined);
  const distributionQuery = useDistributionOverview(doc !== undefined);
  const { save, restore, undo } = useIdentityWriteActions();

  const [lastDiagnosis, setLastDiagnosis] = useState<LastDiagnosis | null>(() => loadLastDiagnosis());
  const [savedConfig] = useState(() => loadDiagnosisPrefs());
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [diagnosisOpen, setDiagnosisOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [distributeOpen, setDistributeOpen] = useState(false);
  const [applyReview, setApplyReview] = useState<{
    version: number;
    appliedCount: number;
    remainingCount: number;
    before: string;
    after: string;
  } | null>(null);

  const defaultsQuery = useDiagnosisDefaults(diagnosisOpen && doc !== undefined);
  const dirty = editing && doc !== undefined && draft !== doc.content;
  const health = useMemo(
    () => (doc === undefined ? 'unknown' : deriveHealth(lastDiagnosis, doc.lastModifiedAt)),
    [doc, lastDiagnosis],
  );
  const healthMeta = describeHealth(health, lastDiagnosis?.suggestionCount ?? 0);
  const distribution = distributionQuery.data;
  const action = nextAction({ health, pending: distribution?.pending ?? 0 });

  // 未保存时刷新/关闭页面先确认（spec 2.2）
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const invalidateBlankDoc = (): void => {
    void queryClient.invalidateQueries({ queryKey: identityKeys.doc });
    void queryClient.invalidateQueries({ queryKey: identityKeys.versions });
  };

  const startEdit = (): void => {
    if (doc === undefined) return;
    setDraft(doc.content);
    setEditing(true);
  };

  const handleSave = (): void => {
    save.mutate(draft, {
      onSuccess: (data) => {
        setEditing(false);
        const version = data.version.version;
        toast.success(`已保存为 v${version} · 建议复检后再分发`, {
          action: {
            label: '撤销',
            onClick: () => {
              undo.mutate(data.version.version, {
                onSuccess: (restored) =>
                  toast.info(`已撤销，回到 v${restored.restoredVersion}`),
              });
            },
          },
        });
      },
      onError: (error: unknown) => toast.error('保存失败', { description: errorText(error) }),
    });
  };

  const handleRunComplete = (result: DiagnosisRunResult): void => {
    if (doc === undefined) return;
    const next: LastDiagnosis = {
      generatedAt: result.disclosure.generatedAt,
      overall: result.overall,
      suggestionCount: result.suggestions.length,
      docLastModifiedAt: doc.lastModifiedAt,
    };
    saveLastDiagnosis(next);
    setLastDiagnosis(next);
    toast.success(`诊断完成 · 当前 v${doc.currentVersion} 已保存在资产箱`, {
      description: '同步到 AI 工具请点「去分发」',
      action: {
        label: '去分发',
        onClick: () => {
          setDiagnosisOpen(false);
          setDistributeOpen(true);
        },
      },
    });
  };

  const handleApplied = async (
    result: ApplySuggestionsResponse,
    remaining: DiagnosisSuggestion[],
  ): Promise<void> => {
    setDiagnosisOpen(false);
    setEditing(false);
    setApplyReview({
      version: result.version.version,
      appliedCount: result.applied.length,
      remainingCount: remaining.length,
      before: doc?.content ?? '',
      after: result.content,
    });
    let modifiedAt = result.version.createdAt;
    try {
      const fresh = await queryClient.fetchQuery({
        queryKey: identityKeys.doc,
        queryFn: () => api.getIdentityDoc(),
        staleTime: 0,
      });
      modifiedAt = fresh.lastModifiedAt;
    } catch {
      // 正文已保存成功；读不到最新时间时退回版本创建时间，不让提示失败
    }
    const next: LastDiagnosis = {
      generatedAt: new Date().toISOString(),
      overall: overallOf(remaining),
      suggestionCount: remaining.length,
      // 旧结论只覆盖保存前的正文；保存后必须复检，不能拿旧结论给新版本背书
      docLastModifiedAt: doc?.lastModifiedAt ?? modifiedAt,
    };
    saveLastDiagnosis(next);
    setLastDiagnosis(next);
    const passed = remaining.length === 0;
    toast.success(
      `已保存为 v${result.version.version} · ${passed ? '建议复检确认' : `还有 ${remaining.length} 条需处理`}`,
      {
        action: { label: '立即复检', onClick: () => setDiagnosisOpen(true) },
      },
    );
  };

  const handleRestore = (version: number): void => {
    restore.mutate(version, {
      onSuccess: (data) => {
        setHistoryOpen(false);
        toast.info(`已生成 v${data.version.version}（内容来自 v${version}），历史都还在`);
      },
      onError: (error: unknown) => toast.error('回退失败', { description: errorText(error) }),
    });
  };

  const createBlank = (): void => {
    void api
      .createFile('identity/profile.md', BLANK_PROFILE)
      .then(() => {
        invalidateBlankDoc();
        toast.success('已创建空白身份骨架');
      })
      .catch((error: unknown) => toast.error('创建失败', { description: errorText(error) }));
  };

  if (docQuery.isLoading) return <IdentityStates loading />;

  if (isMissingDoc(docQuery.error)) {
    return <IdentityStates missing onCreateBlank={createBlank} />;
  }

  if (docQuery.error !== null || doc === undefined) {
    return (
      <IdentityStates
        error={errorText(docQuery.error)}
        onRetry={() => void docQuery.refetch()}
      />
    );
  }

  const versions = versionsQuery.data;
  const railDistribution =
    distribution === null
      ? null
      : {
          current: distribution.targets.length - distribution.pending,
          total: distribution.targets.length,
          note: outdatedToolsText(distribution.targets),
        };

  return (
    <div className="space-y-4">
      <IdentityHeader
        name={doc.name}
        hubPath={doc.hubPath}
        currentVersion={doc.currentVersion}
        lastModifiedAt={doc.lastModifiedAt}
        health={healthMeta}
        action={action}
        onNext={() => (action.kind === 'distribute' ? setDistributeOpen(true) : setDiagnosisOpen(true))}
        onEdit={startEdit}
        onHistory={() => setHistoryOpen(true)}
        onDiagnose={() => setDiagnosisOpen(true)}
        onDistribute={() => setDistributeOpen(true)}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(280px,1fr)] lg:items-start">
        <IdentityDocPanel
          content={editing ? draft : doc.content}
          currentVersion={doc.currentVersion}
          editing={editing}
          dirty={dirty}
          saving={save.isPending}
          onStartEdit={startEdit}
          onChange={setDraft}
          onSave={handleSave}
          onCancel={() => setEditing(false)}
        />
        <IdentityRail
          health={healthMeta}
          lastDiagnosisAt={lastDiagnosis?.generatedAt ?? null}
          suggestionCount={lastDiagnosis?.suggestionCount ?? 0}
          currentVersion={doc.currentVersion}
          versionCount={versions?.versions.length ?? 0}
          distribution={railDistribution}
          supplements={doc.supplements}
          onDistribute={() => setDistributeOpen(true)}
        />
      </div>

      <DiagnosisDrawer
        open={diagnosisOpen}
        onOpenChange={setDiagnosisOpen}
        doc={doc}
        defaults={defaultsQuery.data}
        defaultsLoading={defaultsQuery.isLoading}
        defaultsError={
          defaultsQuery.error === null ? null : errorText(defaultsQuery.error)
        }
        savedConfig={savedConfig}
        onConfigPersist={saveDiagnosisPrefs}
        onApplied={(result, remaining) => void handleApplied(result, remaining)}
        onRunComplete={handleRunComplete}
        onDistribute={() => setDistributeOpen(true)}
        onEditDoc={startEdit}
      />

      <VersionHistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        versions={versions}
        loading={versionsQuery.isLoading}
        error={versionsQuery.error === null ? null : errorText(versionsQuery.error)}
        onRestore={handleRestore}
        restoring={restore.isPending}
      />

      <ApplyDiffDialog
        open={applyReview !== null}
        onOpenChange={(open) => {
          if (!open) setApplyReview(null);
        }}
        version={applyReview?.version ?? 0}
        appliedCount={applyReview?.appliedCount ?? 0}
        remainingCount={applyReview?.remainingCount ?? 0}
        before={applyReview?.before ?? ''}
        after={applyReview?.after ?? ''}
        onDistribute={() => setDistributeOpen(true)}
        onEdit={startEdit}
      />

      <DistributeDialog
        open={distributeOpen}
        onOpenChange={setDistributeOpen}
        targets={distribution?.targets ?? []}
        currentVersion={doc.currentVersion}
        health={health}
        onDistributed={() => {
          void queryClient.invalidateQueries({ queryKey: identityKeys.distribution });
        }}
      />
    </div>
  );
}
