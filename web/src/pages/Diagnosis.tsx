/**
 * 资产诊断页（refine-ux-p0-p2 T5，spec 03）
 *
 * 一个按钮跑完全部整批对象：估预算 → （超门槛弹一次确认）→ 并发诊断 → 结果只出现一次。
 * 技能仍走单条流程（搜索选择 → 诊断 → 修复 → 应用 → 分发）。
 * 必须手动触发：未点击「开始诊断」前不发起任何检查请求；诊断只读不写资产。
 */

import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Search, Stethoscope } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DiagnosisNav } from '@/components/diagnosis/DiagnosisNav';
import { DiagnosisResults, type FlatFinding } from '@/components/diagnosis/DiagnosisResults';
import { DiagnosisPanel } from '@/components/doctor/DiagnosisPanel';
import { SkillDistributionDialog } from '@/components/skills/SkillDistributionDialog';
import { runItemKey, type BatchRunItem } from '@/components/quality/BatchDiagnosisResults';
import { api } from '@/lib/api';
import type { BatchDiagnoseEstimate, DoctorAssetKind, SkillInfo } from '@/types/api';

/** 整批诊断的对象闭集：技能不进批量（走单条流程） */
export const BATCH_KINDS: DoctorAssetKind[] = ['identity', 'rule', 'agent', 'command', 'memory'];

const CONCURRENCY = 4;

type BatchPhase =
  | { kind: 'idle' }
  | { kind: 'estimating' }
  | { kind: 'estimateError'; message: string }
  | { kind: 'ready'; estimate: BatchDiagnoseEstimate }
  | { kind: 'running'; estimate: BatchDiagnoseEstimate }
  | { kind: 'done'; estimate: BatchDiagnoseEstimate };

export default function Diagnosis(): JSX.Element {
  const [phase, setPhase] = useState<BatchPhase>({ kind: 'idle' });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [items, setItems] = useState<Record<string, BatchRunItem>>({});
  const [ranRulesVersion, setRanRulesVersion] = useState('');

  // 技能单条流程：搜索选择（未输入不发请求）→ 选择后挂 DiagnosisPanel
  const [search, setSearch] = useState('');
  const [selectedSkill, setSelectedSkill] = useState<SkillInfo | null>(null);
  const [distributionIds, setDistributionIds] = useState<string[] | null>(null);
  const queryClient = useQueryClient();
  const trimmed = search.trim();
  const skillQuery = useQuery({
    queryKey: ['diagnosis-skill-search', trimmed],
    queryFn: () => api.listSkills({ scope: 'asset', search: trimmed }),
    enabled: trimmed.length > 0,
  });
  const skillOptions = (skillQuery.data?.items ?? []).filter((s) => s.inLibrary);

  const itemList = useMemo(() => Object.values(items), [items]);
  const estimate =
    phase.kind === 'ready' || phase.kind === 'running' || phase.kind === 'done'
      ? phase.estimate
      : null;
  const busy = phase.kind === 'estimating' || phase.kind === 'running';

  async function runTargets(targets: BatchDiagnoseEstimate['targets']): Promise<void> {
    if (targets.length === 0) return;
    const queue = [...targets];
    const worker = async (): Promise<void> => {
      for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
        const key = runItemKey(next);
        setItems((prev) => ({ ...prev, [key]: { ...next, status: 'running' } }));
        try {
          const report = await api.doctorDiagnose(next);
          setItems((prev) => ({ ...prev, [key]: { ...next, status: 'done', report } }));
        } catch (err) {
          setItems((prev) => ({
            ...prev,
            [key]: { ...next, status: 'failed', error: err instanceof Error ? err.message : '诊断失败' },
          }));
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, () => worker()));
  }

  function launch(target: BatchDiagnoseEstimate): void {
    setConfirmOpen(false);
    setPhase({ kind: 'running', estimate: target });
    setRanRulesVersion(target.rulesVersion);
    void runTargets(target.targets).then(() => setPhase({ kind: 'done', estimate: target }));
  }

  async function start(): Promise<void> {
    setConfirmOpen(false);
    setItems({});
    setRanRulesVersion('');
    setPhase({ kind: 'estimating' });
    try {
      const result = await api.estimateBatchDiagnosis({ kinds: BATCH_KINDS });
      if (result.totalAssets === 0) {
        setPhase({ kind: 'done', estimate: result });
        return;
      }
      if (result.willCall > result.limits.confirmAboveCalls) {
        setPhase({ kind: 'ready', estimate: result });
        setConfirmOpen(true);
        return;
      }
      launch(result);
    } catch (err) {
      setPhase({
        kind: 'estimateError',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  function retryFailed(): void {
    const failed = itemList.filter((item) => item.status === 'failed');
    void runTargets(failed.map(({ kind, hubRelativePath }) => ({ kind, hubRelativePath })));
  }

  function ignoreFinding(finding: FlatFinding): void {
    void api
      .ignoreDiagnosisFinding({
        kind: finding.kind,
        hubRelativePath: finding.hubRelativePath,
        ruleId: finding.ruleId,
      })
      .then(() => {
        setItems((prev) => {
          const key = `${finding.kind}:${finding.hubRelativePath}`;
          const item = prev[key];
          if (item?.report === undefined) return prev;
          return {
            ...prev,
            [key]: {
              ...item,
              report: {
                ...item.report,
                findings: (item.report.findings ?? []).map((entry) =>
                  entry.ruleId === finding.ruleId ? { ...entry, ignored: true } : entry,
                ),
              },
            },
          };
        });
      })
      .catch(() => undefined);
  }

  return (
    <div className="space-y-4 p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">资产诊断</h1>
          <p className="text-sm text-muted-foreground">
            一次跑完身份、规则、子代理、命令与记忆，只把需要你处理的问题列出来。诊断只读，不会改资产。
          </p>
          <DiagnosisNav />
        </div>
        <Button data-testid="start-diagnosis" onClick={() => void start()} disabled={busy}>
          {busy ? (
            <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
          ) : (
            <Stethoscope className="mr-1.5 h-4 w-4" />
          )}
          {busy ? '诊断中…' : phase.kind === 'done' ? '重新诊断' : '开始诊断'}
        </Button>
      </header>

      {phase.kind === 'estimateError' && (
        <Card>
          <CardContent className="space-y-2 p-4">
            <p className="text-sm text-destructive">诊断没跑起来：{phase.message}</p>
            <Button variant="outline" size="sm" onClick={() => void start()}>
              重新诊断
            </Button>
          </CardContent>
        </Card>
      )}

      {phase.kind === 'done' && estimate !== null && estimate.totalAssets === 0 && (
        <Card>
          <CardContent className="p-6 text-center text-sm text-muted-foreground">
            当前没有可整批诊断的资产
          </CardContent>
        </Card>
      )}

      {(phase.kind === 'running' || phase.kind === 'done') && estimate !== null &&
        estimate.totalAssets > 0 && (
          <DiagnosisResults
            items={itemList}
            running={phase.kind === 'running'}
            rulesVersion={ranRulesVersion}
            cacheHits={estimate.cacheHits}
            willCall={estimate.willCall}
            totalAssets={estimate.totalAssets}
            onRetryFailed={retryFailed}
            onIgnore={ignoreFinding}
          />
        )}

      {/* 技能单条流程 */}
      <Card data-testid="section-skill">
        <CardContent className="space-y-3 p-4">
          <h2 className="text-lg font-semibold">技能</h2>
          <p className="text-sm text-muted-foreground">
            技能数量多，单条诊断更合适：搜索选择 → 诊断 → 修改 → 应用 → 分发。
          </p>
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              aria-label="搜索技能"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="输入技能名搜索库内技能"
              className="h-9 w-full rounded-md border bg-background pl-8 pr-3 text-sm"
            />
          </div>
          {skillQuery.isFetching && <p className="text-xs text-muted-foreground">搜索中…</p>}
          {skillQuery.isError && (
            <p className="text-xs text-destructive">搜索失败：{String(skillQuery.error)}</p>
          )}
          {skillOptions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {skillOptions.map((skill) => (
                <Button
                  key={skill.id}
                  size="sm"
                  variant={selectedSkill?.id === skill.id ? 'default' : 'outline'}
                  onClick={() => setSelectedSkill(skill)}
                >
                  {skill.name}
                </Button>
              ))}
            </div>
          )}
          {trimmed.length > 0 && !skillQuery.isFetching && skillOptions.length === 0 && (
            <p className="text-xs text-muted-foreground">库内没有匹配的技能</p>
          )}
          {selectedSkill !== null && (
            <div className="space-y-2 border-t pt-3">
              <p className="text-sm font-medium">已选择：{selectedSkill.name}</p>
              <DiagnosisPanel
                kind="skill"
                absolutePath={selectedSkill.path}
                onDistribute={() => setDistributionIds([selectedSkill.id])}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={confirmOpen}
        onOpenChange={(open) => {
          setConfirmOpen(open);
          if (!open) setPhase({ kind: 'idle' });
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>确认发起批量诊断？</DialogTitle>
            <DialogDescription>
              这轮检查需要 {phase.kind === 'ready' ? phase.estimate.willCall : 0}{' '}
              次模型调用，确认后一次跑完；诊断只读，不会修改任何资产。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              取消
            </Button>
            <Button
              onClick={() => {
                if (phase.kind === 'ready') launch(phase.estimate);
              }}
            >
              确认发起
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {distributionIds !== null && (
        <SkillDistributionDialog
          ids={distributionIds}
          onClose={() => setDistributionIds(null)}
          onCompleted={() => {
            void queryClient.invalidateQueries({ queryKey: ['distributions'] });
            void queryClient.invalidateQueries({ queryKey: ['doctor-summary', 'skill'] });
          }}
        />
      )}
    </div>
  );
}
