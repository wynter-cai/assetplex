/**
 * 资产诊断页：四类对象分区（redesign-asset-lifecycle T16，spec G2）
 *
 * 页面按对象分区：整体一致性 / 身份 / 能力目录 / 技能。前三类整批诊断
 * （估预算 → 发起 → 并发逐资产诊断 → 结果按分区回显）；技能走单条流程
 * （搜索选择 → 诊断 → 修改 → 应用 → 分发，复用 DiagnosisPanel / FixFlow /
 * DistributionGate / SkillDistributionDialog）。
 * 必须手动触发：未点击「开始诊断」前不发起任何检查请求；诊断只读不写资产；
 * 诊断规则与执行器复用 add-diagnosis-rules / add-asset-doctor，不改口径。
 */

import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Loader2, Search, Stethoscope } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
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
import { DiagnosisPanel } from '@/components/doctor/DiagnosisPanel';
import { SkillDistributionDialog } from '@/components/skills/SkillDistributionDialog';
import {
  BatchDiagnosisResults,
  assetLink,
  groupFindingsByTitle,
  runItemKey,
  type BatchRunItem,
} from '@/components/quality/BatchDiagnosisResults';
import { KIND_LABEL } from '@/components/quality/ClusterList';
import { api } from '@/lib/api';
import type { BatchDiagnoseEstimate, DiagnosisSeverity, DoctorAssetKind, SkillInfo } from '@/types/api';

/** 前三类整批诊断的对象闭集：技能不进批量（走单条流程，spec G2） */
export const BATCH_KINDS: DoctorAssetKind[] = ['identity', 'rule', 'agent', 'command', 'memory'];
/** 身份分区口径 */
export const IDENTITY_KINDS: DoctorAssetKind[] = ['identity'];
/** 能力目录分区口径：身份与技能之外的规则 / 子代理 / 命令 / 记忆 */
export const CATALOG_KINDS: DoctorAssetKind[] = ['rule', 'agent', 'command', 'memory'];

const CONCURRENCY = 4;
const SEVERITY_LABEL: Record<DiagnosisSeverity, string> = { high: '高', medium: '中', low: '低' };

function severityVariant(severity: DiagnosisSeverity): 'destructive' | 'warning' | 'secondary' {
  if (severity === 'high') return 'destructive';
  if (severity === 'medium') return 'warning';
  return 'secondary';
}

type BatchPhase =
  | { kind: 'idle' }
  | { kind: 'estimating' }
  | { kind: 'estimateError'; message: string }
  | { kind: 'ready'; estimate: BatchDiagnoseEstimate }
  | { kind: 'running'; estimate: BatchDiagnoseEstimate }
  | { kind: 'done'; estimate: BatchDiagnoseEstimate };

/** 分区结果回显：完成 / 失败计数 + 按问题类型聚合的行（资产库深链） */
function SectionOutcome({ items }: { items: BatchRunItem[] }): JSX.Element | null {
  if (items.length === 0) return null;
  const done = items.filter((item) => item.status === 'done').length;
  const failed = items.filter((item) => item.status === 'failed');
  const groups = groupFindingsByTitle(items);
  return (
    <div className="space-y-2" data-testid="section-outcome">
      <p className="text-xs text-muted-foreground">
        共 {items.length} 项 · 完成 {done} · 失败 {failed.length}
      </p>
      {groups.map((group) => (
        <div key={group.title} className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
            <Badge variant={severityVariant(group.severity)}>{SEVERITY_LABEL[group.severity]}</Badge>
            <span>{group.title}</span>
            <span className="text-xs text-muted-foreground">影响 {group.items.length} 个资产</span>
          </div>
          {group.items.map((item) => (
            <div
              key={`${runItemKey(item)}:${group.title}`}
              className="flex items-center justify-between gap-2 rounded-md bg-muted/40 px-2 py-1.5 text-xs"
            >
              <span className="flex items-center gap-1.5">
                <Badge variant="outline">{KIND_LABEL[item.kind]}</Badge>
                <span className="truncate">{item.hubRelativePath}</span>
              </span>
              <Link to={assetLink(item)} className="text-primary underline underline-offset-2">
                在资产库中打开
              </Link>
            </div>
          ))}
        </div>
      ))}
      {failed.map((item) => (
        <p key={runItemKey(item)} className="text-xs text-destructive">
          {KIND_LABEL[item.kind]} · {item.hubRelativePath}：{item.error ?? '诊断失败'}
        </p>
      ))}
    </div>
  );
}

export default function Diagnosis(): JSX.Element {
  const [phase, setPhase] = useState<BatchPhase>({ kind: 'idle' });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [items, setItems] = useState<Record<string, BatchRunItem>>({});
  const [ranRulesVersion, setRanRulesVersion] = useState('');
  const [ranMechanicalOnly, setRanMechanicalOnly] = useState(false);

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
  const identityItems = itemList.filter((item) => IDENTITY_KINDS.includes(item.kind));
  const catalogItems = itemList.filter((item) => CATALOG_KINDS.includes(item.kind));
  const estimate = phase.kind === 'ready' || phase.kind === 'running' || phase.kind === 'done'
    ? phase.estimate
    : null;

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

  function start(): void {
    setConfirmOpen(false);
    setPhase({ kind: 'estimating' });
    api
      .estimateBatchDiagnosis({ kinds: BATCH_KINDS })
      .then((result) => setPhase({ kind: 'ready', estimate: result }))
      .catch((err: unknown) =>
        setPhase({ kind: 'estimateError', message: err instanceof Error ? err.message : String(err) }),
      );
  }

  function launch(target: BatchDiagnoseEstimate): void {
    setPhase({ kind: 'running', estimate: target });
    setRanRulesVersion(target.rulesVersion);
    setRanMechanicalOnly(target.willCall === 0 && target.semanticSkipped > 0);
    void runTargets(target.targets).then(() => setPhase({ kind: 'done', estimate: target }));
  }

  /** 发起闸门：超确认门槛先弹二次确认（spec G2 手动触发与预算护栏） */
  function launchBatch(target: BatchDiagnoseEstimate): void {
    if (target.willCall > target.limits.confirmAboveCalls) {
      setConfirmOpen(true);
      return;
    }
    launch(target);
  }

  function confirmLaunch(): void {
    setConfirmOpen(false);
    if (phase.kind === 'ready') launch(phase.estimate);
  }

  function retryFailed(): void {
    const failed = itemList.filter((item) => item.status === 'failed');
    void runTargets(failed.map(({ kind, hubRelativePath }) => ({ kind, hubRelativePath })));
  }

  return (
    <div className="space-y-4 p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">资产诊断</h1>
          <p className="text-sm text-muted-foreground">
            按对象分区：整体一致性 / 身份 / 能力目录整批诊断，技能走单条流程。诊断只读不改资产，点「开始诊断」才会运行检查。
          </p>
          <DiagnosisNav />
        </div>
        <Button
          data-testid="start-diagnosis"
          onClick={start}
          disabled={phase.kind === 'estimating' || phase.kind === 'running'}
        >
          {phase.kind === 'estimating' ? (
            <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
          ) : (
            <Stethoscope className="mr-1.5 h-4 w-4" />
          )}
          开始诊断
        </Button>
      </header>

      {/* 分区一：整体一致性（前三类整批诊断的聚合视图） */}
      <Card data-testid="section-overview">
        <CardContent className="space-y-3 p-4">
          <h2 className="text-lg font-semibold">整体一致性</h2>
          <p className="text-sm text-muted-foreground">
            身份、能力目录等资产整批诊断后的聚合视图：按问题类型聚类，逐资产给出深链。
          </p>
          {phase.kind === 'estimating' && <p className="text-sm text-muted-foreground">预算估算中…</p>}
          {phase.kind === 'estimateError' && <p className="text-sm text-destructive">{phase.message}</p>}
          {estimate !== null && (
            <p className="text-sm text-muted-foreground">
              共 {estimate.totalAssets} 个资产 · 缓存命中 {estimate.cacheHits} · 将调用 {estimate.willCall} 次 ·
              规则集 v{estimate.rulesVersion}
              {estimate.semanticSkipped > 0 && ` · 本轮跳过 ${estimate.semanticSkipped} 条语义规则`}
            </p>
          )}
          {phase.kind === 'ready' && estimate !== null && estimate.totalAssets === 0 && (
            <p className="text-sm text-muted-foreground">当前没有可整批诊断的资产</p>
          )}
          {phase.kind === 'ready' && estimate !== null && estimate.totalAssets > 0 && (
            <Button data-testid="launch-batch" onClick={() => launchBatch(estimate)}>
              发起诊断
            </Button>
          )}
          {(phase.kind === 'running' || phase.kind === 'done') && itemList.length > 0 && (
            <BatchDiagnosisResults
              items={itemList}
              rulesVersion={ranRulesVersion}
              mechanicalOnly={ranMechanicalOnly}
              running={phase.kind === 'running'}
              onRetryFailed={retryFailed}
            />
          )}
        </CardContent>
      </Card>

      {/* 分区二：身份 */}
      <Card data-testid="section-identity">
        <CardContent className="space-y-3 p-4">
          <h2 className="text-lg font-semibold">身份</h2>
          <p className="text-sm text-muted-foreground">身份资产整批诊断，结果在本区回显。</p>
          <SectionOutcome items={identityItems} />
        </CardContent>
      </Card>

      {/* 分区三：能力目录 */}
      <Card data-testid="section-catalog">
        <CardContent className="space-y-3 p-4">
          <h2 className="text-lg font-semibold">能力目录</h2>
          <p className="text-sm text-muted-foreground">
            规则、子代理、命令与记忆资产整批诊断，结果在本区回显；MCP 资产暂无诊断通道。
          </p>
          <SectionOutcome items={catalogItems} />
        </CardContent>
      </Card>

      {/* 分区四：技能（单条流程） */}
      <Card data-testid="section-skill">
        <CardContent className="space-y-3 p-4">
          <h2 className="text-lg font-semibold">技能</h2>
          <p className="text-sm text-muted-foreground">
            技能走单条流程：搜索选择 → 诊断 → 修改 → 应用 → 分发。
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

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>确认发起批量诊断？</DialogTitle>
            <DialogDescription>
              本轮预计调用模型 {phase.kind === 'ready' ? phase.estimate.willCall : 0} 次，诊断只读，不会修改任何资产。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              取消
            </Button>
            <Button onClick={confirmLaunch}>确认发起</Button>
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
