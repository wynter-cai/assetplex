/**
 * API 请求封装
 */

import type {
  ToolStatus,
  SyncPlan,
  HubFileInfo,
  HubHealth,
  HubConfig,
  FileContent,
  ToolInventory,
  ImportItem,
  ImportResult,
  DiffContent,
  DiffPairContent,
  OverviewData,
  ActivityListResponse,
  ActivityType,
  Asset,
  AssetDetail,
  AssetListResult,
  ListAssetsResponse,
  AssetCategoriesResponse,
  AssemblyResponse,
  DistributionIndexResponse,
  AssetCategoryCode,
  DiscoveredFiles,
  ToolAssetCounts,
  FrontendCategory,
  AgentListResult,
  AgentDetailResult,
  AgentInfo,
  AgentKind,
  AgentTool,
  SkillListResult,
  SkillInfo,
  SkillCatalogResult,
  SkillDiagnoseEstimate,
  SkillDiagnosisSummaryInput,
  PutSkillDiagnosisSummariesResponse,
  SkillDistributionPreview,
  SkillDistributionExecuteRequest,
  SkillDistributionExecuteResponse,
  SkillFunction,
  SkillProvenance,
  SkillAssetScope,
  CriterionAsset,
  CriteriaPackTemplate,
  CriteriaPackImportResult,
  LibraryStatus,
  CurateBatchResult,
  AiClassifyConfigView,
  SaveAiClassifyConfigInput,
  AiConnectionTestInput,
  AiConnectionTestResult,
  ScanWithInsights,
  SyncRunResponse,
  OnboardingStateResponse,
  OnboardingStartResponse,
  OnboardingCompleteResponse,
  OnboardingStepId,
  AiClassifyResult,
  ArbitrationRequest,
  ArbitrationResponse,
  DiagnosisReport,
  DiagnosisRuleListResponse,
  DiagnosisRuleListView,
  RuleValidateResponse,
  IgnoreListResponse,
  DiagnoseEstimate,
  DoctorAssetKind,
  DoctorSummaryResponse,
  DoctorApplyRequest,
  DoctorApplyResponse,
  DoctorUndoResponse,
  IgnoreFindingResponse,
  RestoreFindingResponse,
  FixDraftResponse,
  ProjectListResult,
  ProjectOpenTarget,
  WorkspacesResponse,
  UpdateWorkspacesInput,
  AssetWriteToolCandidate,
  AssetWriteRollbackResult,
  GithubDiscoverResult,
  GithubSkillPreview,
  GithubCurateItemInput,
  GithubCurateResult,
  GithubClassifyEstimate,
  GithubClassifyResult,
  GovernanceHealth,
  GovernanceIssueList,
  QualityOverview,
  BatchDiagnoseEstimate,
  BatchDiagnoseEstimateRequest,
  GovernanceIssueQuery,
  RemediationApplyRequest,
  RemediationApplyResponse,
  RemediationPlan,
  RemediationPlanRequest,
  RemediationUndoResponse,
  DuplicateApplyRequest,
  DuplicateApplyResponse,
  DuplicateMergeDraftRequest,
  DuplicateMergeDraftResponse,
  DuplicateScanRequest,
  DuplicateScanResponse,
  DuplicateUndoResponse,
  GovernanceSuggestionsResponse,
  HomeDashboardResponse,
  IdentityDoc,
  IdentityVersionList,
  IdentityVersionDetail,
  RestoreVersionResponse,
  UndoResponse,
  DiagnosisConfig,
  DiagnosisConfigDefaults,
  PromptPreviewResponse,
  DiagnosisRunRequest,
  DiagnosisRunResult,
  ApplySuggestionsRequest,
  ApplySuggestionsResponse,
  VaultRootInfo,
  SetVaultRootResponse,
  AssetVersionListResponse,
  AssetVersionRestoreResponse,
} from '@/types/api';

const BASE = '/api';

/** 带 HTTP 状态码的接口错误：页面据此区分「空态 404」与真实失败 */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new ApiError(err.error || `HTTP ${res.status}`, res.status);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Hub
  getHubConfig: () => request<HubConfig>('/hub/config'),
  saveHubConfig: (config: HubConfig) =>
    request<{ success: boolean }>('/hub/config', {
      method: 'PUT',
      body: JSON.stringify(config),
    }),
  getHubHealth: () => request<HubHealth>('/hub/health'),
  getOverview: () => request<OverviewData>('/hub/overview'),

  /** 资产库存储位置（add-vault-root-setting） */
  getVaultRoot: () => request<VaultRootInfo>('/hub/vault-root'),
  setVaultRoot: (body: { path: string; migrate: boolean }) =>
    request<SetVaultRootResponse>('/hub/vault-root', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  openVaultRoot: () => request<{ ok: boolean }>('/hub/vault-root/open', { method: 'POST' }),

  /** 活动日志（add-activity-log）：时间倒序，游标翻页 */
  getActivity: (params?: { limit?: number; type?: ActivityType; cursor?: string }) => {
    const qs = new URLSearchParams();
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    if (params?.type !== undefined) qs.set('type', params.type);
    if (params?.cursor !== undefined) qs.set('cursor', params.cursor);
    const q = qs.toString();
    return request<ActivityListResponse>(`/activity${q ? `?${q}` : ''}`);
  },

  /** 资产类别声明源（唯一真相，前端只作 fallback 覆盖） */
  getAssetCategories: () => request<AssetCategoriesResponse>('/asset-categories'),

  /** 六层装配视图；工具 id 只作为查询参数，默认查看我的资产箱 */
  getAssembly: (tool = 'vault') =>
    request<AssemblyResponse>(`/assembly?${new URLSearchParams({ tool }).toString()}`),

  // Tools
  getTools: () => request<{ tools: ToolStatus[] }>('/tools'),
  /** 首跑引导状态（add-zero-config-onboarding T7） */
  getOnboardingState: () => request<OnboardingStateResponse>('/onboarding/state'),
  /** 幂等创建 Hub 骨架（不含空模板） */
  startOnboarding: () => request<OnboardingStartResponse>('/onboarding/start', { method: 'POST' }),
  /** 完成或跳过：写本机标记；persisted=false 时不阻断跳转 */
  completeOnboarding: (body: { outcome: 'completed' | 'skipped'; step: OnboardingStepId }) =>
    request<OnboardingCompleteResponse>('/onboarding/complete', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getTool: (name: string) => request<ToolStatus>(`/tools/${name}`),
  toggleTool: (name: string, enabled?: boolean) =>
    request<{ success: boolean; enabled: boolean }>(`/tools/${name}/toggle`, {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    }),
  detectTool: (name: string) =>
    request<ToolStatus>(`/tools/${name}/detect`, { method: 'POST' }),

  // Sync
  getSyncPlan: (tools?: string[]) => {
    const qs = tools && tools.length ? `?${tools.map((t) => `tool=${encodeURIComponent(t)}`).join('&')}` : '';
    return request<{ plans: SyncPlan[] }>(`/sync/plan${qs}`);
  },
  runSync: (tools?: string[], dryRun = false, opts?: { backup?: boolean }) => {
    const toolQs = tools && tools.length ? tools.map((t) => `tool=${encodeURIComponent(t)}`).join('&') : '';
    const qs = [toolQs, dryRun ? 'dryRun=true' : '', opts?.backup ? 'backup=1' : '']
      .filter(Boolean)
      .join('&');
    return request<SyncRunResponse>(`/sync/run${qs ? `?${qs}` : ''}`, { method: 'POST' });
  },
  reverseImport: (tools?: string[]) => {
    const qs = tools && tools.length ? `?${tools.map((t) => `tool=${encodeURIComponent(t)}`).join('&')}` : '';
    return request<{ results: unknown[] }>(`/sync/reverse-import${qs}`, { method: 'POST' });
  },
  getSyncHistory: () =>
    request<{ history: Array<{ timestamp: string; tool?: string; dryRun: boolean; results: unknown[] }> }>(
      '/sync/history',
    ),

  // Import Wizard
  scanTools: () => request<{ inventories: ToolInventory[] }>('/sync/scan'),
  /** 首跑盘点：附重复/版本不一致洞察（add-zero-config-onboarding T4） */
  scanToolsWithInsights: () =>
    request<ScanWithInsights>('/sync/scan?insights=1'),
  executeImport: (items: ImportItem[]) =>
    request<ImportResult>('/sync/execute-import', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),
  getDiff: (sourcePath: string, hubTargetPath: string) =>
    request<DiffContent>(
      `/sync/diff?sourcePath=${encodeURIComponent(sourcePath)}&hubTargetPath=${encodeURIComponent(hubTargetPath)}`,
    ),
  /** 两个绝对路径只读对比（收纳重名决策台：两个工具各有一版） */
  getDiffPair: (leftPath: string, rightPath: string) =>
    request<DiffPairContent>(
      `/sync/diff-pair?leftPath=${encodeURIComponent(leftPath)}&rightPath=${encodeURIComponent(rightPath)}`,
    ),

  // Files
  listFiles: (category?: string) =>
    request<{ files: HubFileInfo[] }>(`/files${category ? `?category=${category}` : ''}`),
  readFile: (path: string) =>
    request<FileContent>(`/files/${path}`),
  writeFile: (path: string, content: string) =>
    request<{ success: boolean }>(`/files/${path}`, {
      method: 'PUT',
      body: JSON.stringify({ content }),
    }),
  createFile: (path: string, content: string) =>
    request<{ success: boolean }>(`/files`, {
      method: 'POST',
      body: JSON.stringify({ path, content }),
    }),
  deleteFile: (path: string) =>
    request<{ success: boolean }>(`/files/${path}`, { method: 'DELETE' }),

  // Assets
  listAssets: (params?: { category?: AssetCategoryCode; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.category) qs.set('category', params.category);
    if (params?.search) qs.set('search', params.search);
    const q = qs.toString();
    return request<AssetListResult>(`/assets${q ? `?${q}` : ''}`);
  },
  /**
   * 资产清单视图（redesign-asset-lifecycle T11）：同 GET /api/assets，
   * 但按 T10 扩展契约读取每行的职能 / 来源 / 分布 / 诊断字段。
   */
  listAssetsDetailed: (params?: { category?: AssetCategoryCode; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.category) qs.set('category', params.category);
    if (params?.search) qs.set('search', params.search);
    const q = qs.toString();
    return request<ListAssetsResponse>(`/assets${q ? `?${q}` : ''}`);
  },
  getAsset: (id: string) =>
    request<AssetDetail>(`/assets/${encodeURIComponent(id)}`),
  createAsset: (body: { name: string; category: FrontendCategory; content: string }) =>
    request<{ asset: Asset }>('/assets', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateAsset: (id: string, content: string) =>
    request<{ asset: Asset }>(`/assets/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ content }),
    }),

  /** 资产版本历史（redesign-asset-lifecycle T18）：某资产的整文件快照列表（倒序） */
  getAssetVersions: (path: string) =>
    request<AssetVersionListResponse>(`/assets/versions?path=${encodeURIComponent(path)}`),
  /** 回退到指定版本：当前内容先存为新版本，再写入所选版本（可再次回退） */
  restoreAssetVersion: (path: string, version: number) =>
    request<AssetVersionRestoreResponse>('/assets/versions/restore', {
      method: 'POST',
      body: JSON.stringify({ path, version }),
    }),

  /** 分发索引（资产状态与计数的唯一真值源）；refresh=true 跳过服务端 30s 缓存 */
  getDistributions: (refresh = false) =>
    request<DistributionIndexResponse>(`/distributions${refresh ? '?refresh=1' : ''}`),

  // Agents（只读盘点）
  listAgents: (params?: { tool?: AgentTool; kind?: AgentKind; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.tool) qs.set('tool', params.tool);
    if (params?.kind) qs.set('kind', params.kind);
    if (params?.search) qs.set('search', params.search);
    const q = qs.toString();
    return request<AgentListResult>(`/agents${q ? `?${q}` : ''}`);
  },
  getAgent: (id: string) =>
    request<AgentDetailResult>(`/agents/${encodeURIComponent(id)}`),
  createAgent: (body: { name: string; description?: string; content: string }) =>
    request<{ agent: AgentInfo }>('/agents', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateAgent: (id: string, content: string) =>
    request<{ agent: AgentInfo }>(`/agents/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ content }),
    }),
  deleteAgent: (id: string) =>
    request<{ success: boolean }>(`/agents/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Skills（分类全貌，只读 + 职能覆盖；scope 视图口径预设）
  listSkills: (params?: { scope?: SkillAssetScope | 'all'; function?: SkillFunction; provenance?: SkillProvenance; status?: LibraryStatus; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.scope) qs.set('scope', params.scope);
    if (params?.function) qs.set('function', params.function);
    if (params?.provenance) qs.set('provenance', params.provenance);
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    const q = qs.toString();
    return request<SkillListResult>(`/skills${q ? `?${q}` : ''}`);
  },
  /** 技能分类全貌看板：概览计数 + 当前筛选下的条目（refactor-skill-catalog T8） */
  getSkillCatalog: (params?: { scope?: SkillAssetScope | 'all'; function?: SkillFunction; provenance?: SkillProvenance; status?: LibraryStatus; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.scope) qs.set('scope', params.scope);
    if (params?.function) qs.set('function', params.function);
    if (params?.provenance) qs.set('provenance', params.provenance);
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    const q = qs.toString();
    return request<SkillCatalogResult>(`/skills/catalog${q ? `?${q}` : ''}`);
  },
  /** 子集诊断预估（零模型零写库）；发起前必须调用，前端不得自行推算成本 */
  estimateSkillDiagnosis: (ids: string[]) =>
    request<SkillDiagnoseEstimate>('/skills/diagnose/estimate', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  /** 批量诊断结果回写摘要（服务端算内容哈希；部分成功语义） */
  putSkillDiagnosisSummaries: (items: SkillDiagnosisSummaryInput[]) =>
    request<PutSkillDiagnosisSummariesResponse>('/skills/diagnosis-summary', {
      method: 'PUT',
      body: JSON.stringify({ items }),
    }),
  /** 批量分发影响清单（零写入）；确认执行前必须先预览拿 token */
  previewSkillDistribution: (ids: string[]) =>
    request<SkillDistributionPreview>('/skills/distribution/preview', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  /** 批量分发执行（冲突默认不覆盖；单工具失败不中断其他工具） */
  executeSkillDistribution: (body: SkillDistributionExecuteRequest) =>
    request<SkillDistributionExecuteResponse>('/skills/distribution/execute', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  overrideSkillFunction: (id: string, functionCategory: SkillFunction) =>
    request<{ skill: SkillInfo }>(`/skills/${encodeURIComponent(id)}/function`, {
      method: 'PUT',
      body: JSON.stringify({ functionCategory }),
    }),
  getSkill: (id: string) =>
    request<{ skill: SkillInfo; rawContent: string }>(`/skills/${encodeURIComponent(id)}`),
  createSkill: (body: { name: string; description?: string; content: string }) =>
    request<{ skill: SkillInfo }>('/skills', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateSkill: (id: string, content: string) =>
    request<{ skill: SkillInfo }>(`/skills/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ content }),
    }),
  deleteSkill: (id: string) =>
    request<{ success: boolean }>(`/skills/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  batchSetSkillFunction: (ids: string[], functionCategory: SkillFunction) =>
    request<{ updated: SkillInfo[]; missing: string[] }>('/skills/function-batch', {
      method: 'POST',
      body: JSON.stringify({ ids, functionCategory }),
    }),
  curateSkill: (body: { id: string; name?: string }) =>
    request<{ skill: SkillInfo }>('/skills/curate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  curateSkillsBatch: (ids: string[]) =>
    request<CurateBatchResult>('/skills/curate-batch', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),

  // Criteria 裁决准则（列表/准则包只读聚合；单条增删改复用上方 /files 接口）
  listCriteria: () =>
    request<{ criteria: CriterionAsset[] }>('/criteria'),
  listCriteriaPack: () =>
    request<{ templates: CriteriaPackTemplate[] }>('/criteria/pack'),
  importCriteriaPack: (slugs: string[]) =>
    request<CriteriaPackImportResult>('/criteria/import-pack', {
      method: 'POST',
      body: JSON.stringify({ slugs }),
    }),

  // AI 智能分类（配置 + 显式触发，结果按内容 hash 缓存）
  getAiClassifyConfig: () =>
    request<AiClassifyConfigView>('/skills/ai-classify/config'),
  saveAiClassifyConfig: (body: SaveAiClassifyConfigInput) =>
    request<AiClassifyConfigView>('/skills/ai-classify/config', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  testAiConnection: (body: AiConnectionTestInput) =>
    request<AiConnectionTestResult>('/skills/ai-classify/test', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  aiClassifySkills: (ids?: string[]) =>
    request<AiClassifyResult>('/skills/ai-classify', {
      method: 'POST',
      body: JSON.stringify(ids ? { ids } : {}),
    }),

  // 冲突仲裁（advisory-only：后端只读+调模型，永不落盘；采纳由导入确认提交）
  arbitrate: (body: ArbitrationRequest) =>
    request<ArbitrationResponse>('/arbitration', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // 资产医生（advisory-only：诊断只读永不写库；修复入口在 Phase F）
  doctorDiagnose: (body: { kind: DoctorAssetKind; hubRelativePath: string }) =>
    request<DiagnosisReport>('/doctor/diagnose', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  doctorEstimate: (category: DoctorAssetKind) =>
    request<DiagnoseEstimate>(`/doctor/estimate?category=${encodeURIComponent(category)}`),

  /**
   * 单资产诊断摘要（refactor-asset-pipeline T3）：详情打开即读上次结论，
   * 服务端保证零模型调用；是否会花钱看 `willCallModel`，前端不自行推断。
   */
  getDoctorSummary: (params: { kind: DoctorAssetKind; hubRelativePath: string }) =>
    request<DoctorSummaryResponse>(
      `/doctor/summary?kind=${encodeURIComponent(params.kind)}&hubRelativePath=${encodeURIComponent(params.hubRelativePath)}`,
    ),

  // 医生修复链（Phase F）：草案零写库；落盘唯一入口 apply 携带用户确认内容；撤销走备份区不走分发回滚
  doctorFixDraft: (body: { kind: DoctorAssetKind; hubRelativePath: string; issueIndexes: number[] }) =>
    request<FixDraftResponse>('/doctor/fix-draft', { method: 'POST', body: JSON.stringify(body) }),
  doctorApply: (body: DoctorApplyRequest) =>
    request<DoctorApplyResponse>('/doctor/apply', { method: 'POST', body: JSON.stringify(body) }),
  doctorUndo: (backupRef: string) =>
    request<DoctorUndoResponse>('/doctor/undo', { method: 'POST', body: JSON.stringify({ backupRef }) }),

  // Governance（add-asset-governance Phase H：真实健康分与下钻）
  getGovernanceHealth: (refresh = false) =>
    request<GovernanceHealth>(`/governance/health${refresh ? '?refresh=1' : ''}`),
  getGovernanceIssues: (query: GovernanceIssueQuery) => {
    const params = new URLSearchParams({ dimension: query.dimension });
    if (query.severityFloor !== undefined) params.set('severityFloor', query.severityFloor);
    if (query.limit !== undefined) params.set('limit', String(query.limit));
    if (query.offset !== undefined) params.set('offset', String(query.offset));
    return request<GovernanceIssueList>(`/governance/issues?${params.toString()}`);
  },
  /** 质量中心全局概览（聚类 + 影响面排序 + 待处理总数同源） */
  getQualityOverview: (refresh = false) =>
    request<QualityOverview>(`/governance/overview${refresh ? '?refresh=1' : ''}`),
  /**
   * 跨类别批量诊断预估（refactor-governance-center T4）：零模型零写库。
   * 缺任一成本字段时前端必须禁用发起，不自行推算。
   */
  estimateBatchDiagnosis: (body: BatchDiagnoseEstimateRequest) =>
    request<BatchDiagnoseEstimate>('/governance/diagnose/estimate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  /** 规则清单（与诊断引擎同一份规则集，含版本与计数） */
  getDiagnosisRules: () => request<DiagnosisRuleListView | DiagnosisRuleListResponse>('/diagnosis/rules'),
  /** 保存用户规则前的校验（零写库；坏条只告警） */
  validateUserRules: (body: { content: string; targetPath: string }) =>
    request<RuleValidateResponse>('/diagnosis/rules/validate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  /** 忽略清单（含内容变更后自动失效条数） */
  getDiagnosisIgnores: () => request<IgnoreListResponse>('/diagnosis/ignore'),
  /** 忽略一条 finding（按路径 + 规则绑定；内容变更后自动失效并重新提示） */
  ignoreDiagnosisFinding: (body: {
    kind: DoctorAssetKind;
    hubRelativePath: string;
    ruleId: string;
    contentHash?: string;
  }) =>
    request<IgnoreFindingResponse>('/diagnosis/ignore', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  /** 恢复一条被忽略的 finding */
  restoreDiagnosisFinding: (params: { hubRelativePath: string; ruleId: string }) =>
    request<RestoreFindingResponse>(
      `/diagnosis/ignore?hubRelativePath=${encodeURIComponent(params.hubRelativePath)}&ruleId=${encodeURIComponent(params.ruleId)}`,
      { method: 'DELETE' },
    ),
  getRemediationPlan: (body: RemediationPlanRequest = {}) =>
    request<RemediationPlan>('/governance/remediation/plan', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  applyRemediation: (body: RemediationApplyRequest) =>
    request<RemediationApplyResponse>('/governance/remediation/apply', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  undoRemediation: (batchId: string) =>
    request<RemediationUndoResponse>('/governance/remediation/undo', {
      method: 'POST',
      body: JSON.stringify({ batchId }),
    }),

  // 重复治理（Phase K）：扫描零模型；草案零写库；apply 归档不删除；undo 还原
  scanDuplicates: (body: DuplicateScanRequest = {}) =>
    request<DuplicateScanResponse>('/governance/duplicates/scan', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getDuplicateMergeDraft: (body: DuplicateMergeDraftRequest) =>
    request<DuplicateMergeDraftResponse>('/governance/duplicates/merge-draft', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  applyDuplicateMerge: (body: DuplicateApplyRequest) =>
    request<DuplicateApplyResponse>('/governance/duplicates/apply', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  undoDuplicateMerge: (groupId: string) =>
    request<DuplicateUndoResponse>('/governance/duplicates/undo', {
      method: 'POST',
      body: JSON.stringify({ groupId }),
    }),
  getGovernanceSuggestions: () => request<GovernanceSuggestionsResponse>('/governance/suggestions'),

  /** 首页行动面板聚合（只读；refresh=true 绕过服务端 30s 缓存，「重新诊断」用） */
  getHomeDashboard: (params?: { issuesLimit?: number; refresh?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.issuesLimit !== undefined) qs.set('issuesLimit', String(params.issuesLimit));
    if (params?.refresh === true) qs.set('refresh', '1');
    const q = qs.toString();
    return request<HomeDashboardResponse>(`/home/dashboard${q ? `?${q}` : ''}`);
  },

  // Workspaces（项目级技能工作区发现）
  getWorkspaces: () => request<WorkspacesResponse>('/workspaces'),
  updateWorkspaces: (body: UpdateWorkspacesInput) =>
    request<WorkspacesResponse>('/workspaces', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  // Projects（AI-Coding 项目可视化）
  listProjects: (params?: { existingOnly?: boolean; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.existingOnly) qs.set('existingOnly', 'true');
    if (params?.search) qs.set('search', params.search);
    const q = qs.toString();
    return request<ProjectListResult>(`/projects${q ? `?${q}` : ''}`);
  },
  openProject: (id: string, target: ProjectOpenTarget) =>
    request<{ ok: boolean }>(`/projects/${encodeURIComponent(id)}/open`, {
      method: 'POST',
      body: JSON.stringify({ target }),
    }),

  // Tool detail (connection detail)
  getToolDetail: (toolName: string) =>
    request<{
      tool: ToolStatus;
      /** 可收藏文件列表（服务端已按 conflict=none 筛过） */
      discovered?: DiscoveredFiles;
      /** 三口径计数；读不到索引/资产清单时为 null，界面不得编数字 */
      assetCounts?: ToolAssetCounts | null;
    }>(`/tools/${encodeURIComponent(toolName)}/detail`),

  // 类别支持矩阵与分发回滚（资产医生修复分发、资产分发对话框共用）
  getDistributionTools: () => request<{ tools: AssetWriteToolCandidate[] }>('/distributions/tools'),
  rollbackRemediation: (writeId: string) =>
    request<AssetWriteRollbackResult>('/remediations/rollback', {
      method: 'POST',
      body: JSON.stringify({ swapId: writeId }),
    }),

  // GitHub 技能发现（add-github-skill-source：发现/预览/入库/打标，均显式手动触发）
  // 身份工作台（redesign-identity-workbench T9-T14）
  getIdentityDoc: () => request<IdentityDoc>('/identity/doc'),
  listIdentityVersions: () => request<IdentityVersionList>('/identity/versions'),
  getIdentityVersion: (version: number) =>
    request<IdentityVersionDetail>(`/identity/versions/${version}`),
  saveIdentityVersion: (content: string) =>
    request<RestoreVersionResponse>('/identity/save', {
      method: 'POST',
      body: JSON.stringify({ hubPath: 'identity/profile.md', content }),
    }),
  restoreIdentityVersion: (version: number) =>
    request<RestoreVersionResponse>('/identity/restore', {
      method: 'POST',
      body: JSON.stringify({ hubPath: 'identity/profile.md', version }),
    }),
  undoIdentity: (version: number) =>
    request<UndoResponse>('/identity/undo', {
      method: 'POST',
      body: JSON.stringify({ version }),
    }),
  getIdentityDiagnosisConfig: () =>
    request<DiagnosisConfigDefaults>('/identity/diagnosis/config'),
  previewIdentityPrompt: (config: DiagnosisConfig) =>
    request<PromptPreviewResponse>('/identity/diagnosis/preview', {
      method: 'POST',
      body: JSON.stringify({ config }),
    }),
  runIdentityDiagnosis: (body: DiagnosisRunRequest) =>
    request<DiagnosisRunResult>('/identity/diagnosis/run', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  applyIdentitySuggestions: (body: ApplySuggestionsRequest) =>
    request<ApplySuggestionsResponse>('/identity/apply', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  github: {
    discover: (source: string, force = false) =>
      request<GithubDiscoverResult>('/github/discover', {
        method: 'POST',
        body: JSON.stringify({ source, force }),
      }),
    preview: (body: { repo: string; sha: string; skillPath: string }) =>
      request<GithubSkillPreview>('/github/preview', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    curate: (body: { repo: string; sha: string; items: GithubCurateItemInput[] }) =>
      request<GithubCurateResult>('/github/curate', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    classifyEstimate: (body: { repo: string; sha: string; skillPaths: string[] }) =>
      request<GithubClassifyEstimate>('/github/classify/estimate', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    classify: (body: { repo: string; sha: string; skillPaths: string[] }) =>
      request<GithubClassifyResult>('/github/classify', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
  },
};
