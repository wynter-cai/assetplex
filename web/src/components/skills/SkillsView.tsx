import { useEffect, useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/layout/PageHeader';
import { api } from '@/lib/api';
import { toast } from '@/lib/toast-store';
import { errorMessage } from '@/lib/error-message';
import { SkillCard } from './SkillCard';
import { SkillDetail } from './SkillDetail';
import { SkillCreateDialog } from './SkillCreateDialog';
import { SkillsToolbar, type SkillsDimension, type LibraryStatusFilter } from './SkillsToolbar';
import { SkillsBatchBar } from './SkillsBatchBar';
import { SkillCatalogBoard } from './SkillCatalogBoard';
import { SkillDiagnosisDialog } from './SkillDiagnosisDialog';
import { SkillDistributionDialog } from './SkillDistributionDialog';
import { ScopeSkillsPanel } from './ScopeSkillsPanel';
import { SkillsCheckupSection } from '@/components/doctor/SkillsCheckupSection';
import { FUNCTION_LABELS, PROVENANCE_LABELS, FUNCTION_ORDER, PROVENANCE_ORDER } from './skill-labels';
import { useAiClassify } from './use-ai-classify';
import { AiConfigDialog } from './AiConfigDialog';
import type { SkillInfo, SkillFunction, SkillProvenance } from '@/types/api';
import type { DiagnosisRow } from './use-skill-diagnosis-pool';

/** 技能分类全貌主视图（资产库 /vault/skill 下渲染） */
export function SkillsView(): JSX.Element {
  const queryClient = useQueryClient();
  const [dimension, setDimension] = useState<SkillsDimension>('provenance');
  const [functionFilter, setFunctionFilter] = useState<SkillFunction | null>(null);
  const [provenanceFilter, setProvenanceFilter] = useState<SkillProvenance | null>(null);
  const [statusFilter, setStatusFilter] = useState<LibraryStatusFilter>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<SkillInfo | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [batchFunction, setBatchFunction] = useState<SkillFunction>('other');
  const [applying, setApplying] = useState(false);
  const [curating, setCurating] = useState(false);
  // 环境折叠入口（spec refactor-skill-overview：环境与工作区默认不公示）
  const [envOpen, setEnvOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  // 本次所选（T10）：勾选集或某个分组行，与当前筛选可组合；暂存 ids 由预估/影响清单解释
  const [diagnosisIds, setDiagnosisIds] = useState<string[] | null>(null);
  const [distributionIds, setDistributionIds] = useState<string[] | null>(null);
  /** 从诊断结果「去修复」进入详情时滚到资产医生（T12） */
  const [focusDoctor, setFocusDoctor] = useState(false);

  /** 新建成功后打开新技能详情 */
  const handleCreated = (skill: SkillInfo): void => setSelected(skill);

  const statusParam = statusFilter === 'all' ? undefined : statusFilter;
  const { data, isLoading, error } = useQuery({
    queryKey: ['skills', 'asset', functionFilter, provenanceFilter, statusFilter, search],
    queryFn: () =>
      api.listSkills({
        scope: 'asset',
        function: functionFilter ?? undefined,
        provenance: provenanceFilter ?? undefined,
        status: statusParam,
        search: search || undefined,
      }),
    // 切 tab/筛选时沿用上一份数据渲染，数字不闪 0（spec fix-scan-count-gaps）
    placeholderData: keepPreviousData,
  });

  // 看板统计与列表同筛选条件、分开发请求：统计失败只降级看板（spec R1.4）
  const {
    data: catalog,
    isFetching: catalogFetching,
    error: catalogError,
    refetch: refetchCatalog,
  } = useQuery({
    queryKey: ['skills', 'catalog', functionFilter, provenanceFilter, statusFilter, search],
    queryFn: () =>
      api.getSkillCatalog({
        scope: 'asset',
        function: functionFilter ?? undefined,
        provenance: provenanceFilter ?? undefined,
        status: statusParam,
        search: search || undefined,
      }),
    placeholderData: keepPreviousData,
    retry: false,
  });

  // 卡片与详情复用 catalog 的分类依据/摘要字段（T9）；catalog 失败时退回列表条目
  const catalogById = new Map((catalog?.items ?? []).map((item) => [item.id, item] as const));
  const withCatalogFields = (s: SkillInfo): SkillInfo => catalogById.get(s.id) ?? s;

  // 筛选/维度/搜索变化时清空勾选（勾选集合只对当前结果有意义）
  useEffect(() => {
    setCheckedIds(new Set());
  }, [dimension, functionFilter, provenanceFilter, statusFilter, search]);

  // AI 分类统一触发逻辑（未配置时先弹配置对话框，保存后自动续跑）
  const ai = useAiClassify();

  // 全量清单（无筛选）用于「全部 AI 分类」待分类计数：
  // 手动跳过、AI 源为缓存命中，仅关键词源需要实际调用 LLM
  const { data: allData } = useQuery({
    queryKey: ['skills', 'asset', null, null, 'all', ''],
    queryFn: () => api.listSkills({ scope: 'asset' }),
    staleTime: 30_000,
  });
  const pendingAiCount = allData
    ? allData.items.filter((s) => s.functionSource === 'keyword').length
    : 0;
  // 环境 / 工作区入口计数用全量资产口径（不带筛选），避免库状态/搜索影响入口数字
  const environmentCount = allData?.countByScope.environment ?? data?.countByScope.environment ?? 0;
  const workspaceCount = allData?.countByScope.workspace ?? data?.countByScope.workspace ?? 0;

  const switchDimension = (next: SkillsDimension): void => {
    setDimension(next);
    // 切换维度时清空出处/职能筛选（库状态与维度正交，保持不变）
    setFunctionFilter(null);
    setProvenanceFilter(null);
  };

  const checkAll = (): void => {
    if (!data) return;
    setCheckedIds(new Set(data.items.map((s) => s.id)));
  };
  const clearChecked = (): void => setCheckedIds(new Set());
  /** 空态「扫描本机技能」：重跑列表查询即触发后端重新扫描 */
  const rescanSkills = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['skills'] });
  };

  /** 发起诊断：不在此层过滤未入库项，由预估逐条说明原因 */
  const openDiagnosis = (ids: string[]): void => {
    if (ids.length === 0) return;
    setDiagnosisIds(ids);
  };
  /** 发起分发：未入库/不支持类别由影响清单逐条说明 */
  const openDistribution = (ids: string[]): void => {
    if (ids.length === 0) return;
    setDistributionIds(ids);
  };

  /** 打开/收起技能详情（同卡再点收起）；切换选择时清掉「滚到医生」意图 */
  const selectSkill = (next: SkillInfo): void => {
    setFocusDoctor(false);
    setSelected((prev) => (prev?.id === next.id ? null : next));
  };

  /** 诊断结果「去修复」：关结果面板，打开该技能详情并定位资产医生 */
  const openFix = (row: DiagnosisRow): void => {
    setDiagnosisIds(null);
    const found =
      data?.items.find((s) => s.id === row.target.id) ?? catalog?.items.find((s) => s.id === row.target.id);
    if (found === undefined) {
      toast.info('该技能已不在当前视图', { description: '请刷新后重试' });
      return;
    }
    setFocusDoctor(true);
    setSelected(withCatalogFields(found));
  };

  const applyBatch = (): void => {
    if (checkedIds.size === 0 || applying) return;
    setApplying(true);
    const ids = Array.from(checkedIds);
    api
      .batchSetSkillFunction(ids, batchFunction)
      .then((result) => {
        if (result.missing.length > 0) {
          toast.info('部分技能未应用修改', {
            description: `${result.missing.length} 个技能未找到，可能已被删除`,
            details: result.missing,
          });
        }
        setCheckedIds(new Set());
        void queryClient.invalidateQueries({ queryKey: ['skills'] });
      })
      .catch((err: unknown) => {
        toast.error('批量修改失败', { description: errorMessage(err) });
      })
      .finally(() => setApplying(false));
  };

  /** 批量收藏：仅收藏勾选中的未入库技能，结果汇总提示（spec add-skill-curation） */
  const applyCurate = (): void => {
    if (!data || curating) return;
    const checked = data.items.filter((s) => checkedIds.has(s.id));
    const targets = checked.filter((s) => !s.inLibrary);
    const skipped = checked.filter((s) => s.inLibrary);
    if (targets.length === 0) return;
    setCurating(true);
    api
      .curateSkillsBatch(targets.map((s) => s.id))
      .then((result) => {
        const skipParts = [
          ...skipped.map((s) => `${s.name}：已在我的库`),
          ...result.failed.map((f) => `${f.name}：${f.error}`),
        ];
        if (result.created.length > 0) {
          toast.success(`收藏完成：成功 ${result.created.length} 个`, {
            description: skipParts.length > 0 ? `跳过 ${skipParts.length} 个` : undefined,
            details: skipParts.length > 0 ? skipParts : undefined,
          });
        } else {
          toast.error('收藏失败', {
            description: `${skipParts.length} 个技能未能收藏`,
            details: skipParts,
          });
        }
        setCheckedIds(new Set());
        void queryClient.invalidateQueries({ queryKey: ['skills'] });
      })
      .catch((err: unknown) => {
        toast.error('批量收藏失败', { description: errorMessage(err) });
      })
      .finally(() => setCurating(false));
  };

  const hasActiveFilter =
    functionFilter !== null ||
    provenanceFilter !== null ||
    statusFilter !== 'all' ||
    search.trim() !== '';
  const clearFilter = (): void => {
    setFunctionFilter(null);
    setProvenanceFilter(null);
    setStatusFilter('all');
    setSearch('');
  };

  // 按当前维度分组（仅展示有技能的分组）
  const groups: Array<{ key: string; label: string; items: SkillInfo[] }> = [];
  if (data) {
    const order: string[] = dimension === 'function' ? FUNCTION_ORDER : PROVENANCE_ORDER;
    const labels: Record<string, string> = dimension === 'function' ? FUNCTION_LABELS : PROVENANCE_LABELS;
    for (const key of order) {
      const items = data.items.filter((s) =>
        dimension === 'function' ? s.functionCategory === key : s.provenance === key,
      );
      if (items.length > 0) groups.push({ key, label: labels[key], items });
    }
  }

  const showCurate = Boolean(data && data.items.some((s) => checkedIds.has(s.id) && !s.inLibrary));
  /** 勾选中已入库数量：为 0 时诊断/分发禁用（spec R7.2） */
  const inLibraryCheckedCount = data
    ? data.items.filter((s) => checkedIds.has(s.id) && s.inLibrary).length
    : 0;

  return (
    <div className="flex min-w-0 flex-1 gap-4">
      <div className="flex min-w-0 flex-1 flex-col">
      {/* 页头（spec refactor-design-system page-headers：类别 H1 + 主操作） */}
      <PageHeader
        title="技能"
        subtitle="盘点各工具安装的技能，收藏到我的库后统一分发到工具"
        actions={
          <div className="flex items-center gap-3">
            <SkillsCheckupSection />
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Sparkles className="h-3.5 w-3.5 mr-1.5" />
              新建技能
            </Button>
          </div>
        }
      />
      <SkillCatalogBoard
        overview={catalog}
        items={catalog?.items ?? []}
        loading={catalogFetching}
        {...(catalogError === null ? {} : { error: catalogError })}
        onRetry={() => void refetchCatalog()}
        onOpenSkill={selectSkill}
        onDiagnoseGroup={(skills) => openDiagnosis(skills.map((s) => s.id))}
        onDistributeGroup={(skills) => openDistribution(skills.map((s) => s.id))}
        statusFilter={statusFilter}
        onToggleStatus={(status) => setStatusFilter((prev) => (prev === status ? 'all' : status))}
        workspaceOpen={workspaceOpen}
        environmentOpen={envOpen}
        onToggleWorkspace={() => setWorkspaceOpen((v) => !v)}
        onToggleEnvironment={() => setEnvOpen((v) => !v)}
      />
      <SkillsToolbar
        dimension={dimension}
        statusFilter={statusFilter}
        provenanceFilter={provenanceFilter}
        functionFilter={functionFilter}
        counts={data}
        search={search}
        hasActiveFilter={hasActiveFilter}
        pendingAiCount={pendingAiCount}
        ai={ai}
        onDimensionSwitch={switchDimension}
        onStatusChange={setStatusFilter}
        onProvenanceChip={(p) => {
          setDimension('provenance');
          setFunctionFilter(null);
          setProvenanceFilter(provenanceFilter === p ? null : p);
        }}
        onFunctionChip={(f) => {
          setDimension('function');
          setProvenanceFilter(null);
          setFunctionFilter(functionFilter === f ? null : f);
        }}
        onSearchChange={setSearch}
        onClearFilter={clearFilter}
      />

      {/* 批量操作条（有勾选时出现） */}
      {checkedIds.size > 0 && (
        <SkillsBatchBar
          checkedCount={checkedIds.size}
          inLibraryCheckedCount={inLibraryCheckedCount}
          showCurate={showCurate}
          aiRunning={ai.running}
          applying={applying}
          curating={curating}
          batchFunction={batchFunction}
          onCheckAll={checkAll}
          onClearChecked={clearChecked}
          onClassifyChecked={() => ai.classify(Array.from(checkedIds))}
          onCurate={applyCurate}
          onBatchFunctionChange={setBatchFunction}
          onApply={applyBatch}
          onDiagnoseChecked={() => openDiagnosis(Array.from(checkedIds))}
          onDistributeChecked={() => openDistribution(Array.from(checkedIds))}
        />
      )}

      {diagnosisIds !== null && (
        <SkillDiagnosisDialog
          ids={diagnosisIds}
          onClose={() => setDiagnosisIds(null)}
          onOpenFix={openFix}
        />
      )}
      {distributionIds !== null && (
        <SkillDistributionDialog
          ids={distributionIds}
          onClose={() => setDistributionIds(null)}
          onCompleted={() => {
            void queryClient.invalidateQueries({ queryKey: ['skills'] });
            void queryClient.invalidateQueries({ queryKey: ['distributions'] });
          }}
        />
      )}

      <p className="text-xs text-muted-foreground mb-3">
        {hasActiveFilter
          ? `当前视图 ${data?.items.length ?? 0} 个技能`
          : `去重后共 ${data?.total ?? 0} 个技能（同名副本已合并）`}
      </p>

      {error && (
        <Card className="p-6 text-center text-destructive">
          加载失败: {error instanceof Error ? error.message : String(error)}
        </Card>
      )}

      {isLoading && (
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(270px,100%),1fr))]">
          {Array.from({ length: 9 }).map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-lg" />
          ))}
        </div>
      )}

      {!isLoading && data && (
        groups.length === 0 ? (
          data.total === 0 && !hasActiveFilter && environmentCount === 0 ? (
            /* Scenario 7.1：本机与我的库都没有任何技能 */
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Sparkles className="h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-1">还没有任何技能</h3>
              <p className="text-sm text-muted-foreground">扫描本机已安装的技能，或直接新建一个。</p>
              <div className="mt-3 flex items-center gap-2">
                <Button size="sm" onClick={rescanSkills}>扫描本机技能</Button>
                <Button variant="outline" size="sm" onClick={() => setCreateOpen(true)}>新建技能</Button>
              </div>
            </div>
          ) : (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Sparkles className="h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-1">没有匹配的技能</h3>
            <p className="text-sm text-muted-foreground">试试清除筛选或更换关键字</p>
            {/* Scenario 4：空态说明搜索限资产口径，一键展开环境入口（不自动切视图） */}
            <p className="text-sm text-muted-foreground mt-2">
              当前只搜索资产（我的库与自建技能）；市场 / 插件 / 内置技能可在下方「本机技能环境」查看
            </p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => setEnvOpen(true)}>
              展开本机技能环境 {environmentCount}
            </Button>
          </div>
          )
        ) : (
          <div className="space-y-6">
            {groups.map((group) => (
              <section key={group.key}>
                <h2 className="text-sm font-semibold mb-2 flex items-center gap-2">
                  {group.label}
                  <span className="text-xs font-normal text-muted-foreground">{group.items.length}</span>
                </h2>
                <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(270px,100%),1fr))]">
                  {group.items.map((skill) => (
                    <SkillCard
                      key={skill.id}
                      skill={withCatalogFields(skill)}
                      active={selected?.id === skill.id}
                      checked={checkedIds.has(skill.id)}
                      onSelect={selectSkill}
                      onCheckChange={(id, checked) =>
                        setCheckedIds((prev) => {
                          const next = new Set(prev);
                          if (checked) next.add(id);
                          else next.delete(id);
                          return next;
                        })
                      }
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )
      )}

      {/* 底部常驻折叠入口：工作区 / 环境不公示，展开才查询（Scenario 2/4） */}
      {data && (
        <>
          <ScopeSkillsPanel
            scope="workspace"
            open={workspaceOpen}
            onToggle={() => setWorkspaceOpen((v) => !v)}
            count={workspaceCount}
            selectedId={selected?.id ?? null}
            onSelect={selectSkill}
          />
          <ScopeSkillsPanel
            scope="environment"
            open={envOpen}
            onToggle={() => setEnvOpen((v) => !v)}
            count={environmentCount}
            selectedId={selected?.id ?? null}
            onSelect={selectSkill}
          />
        </>
      )}
      </div>

      {/* key 绑定选中 id：换技能时重建面板，内部滚动位置随新对象回到顶部 */}
      {selected && (
        <SkillDetail
          key={selected.id}
          skill={selected}
          onClose={() => setSelected(null)}
          onCurated={(s) => setSelected(s)}
          focusDoctor={focusDoctor}
        />
      )}

      <SkillCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={handleCreated}
      />

      <AiConfigDialog
        open={ai.configOpen}
        onOpenChange={ai.setConfigOpen}
        onSaved={ai.resumePending}
      />
    </div>
  );
}
