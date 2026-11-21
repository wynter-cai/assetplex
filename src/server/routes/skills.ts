/**
 * 技能分类全貌 API 路由
 *
 * GET  /api/skills                        列出（可按视图口径 scope/职能/来源筛选、搜索；AI 缓存自动应用）
 * PUT  /api/skills/:id/function           手动覆盖某技能的职能分类
 * POST /api/skills/function-batch         批量覆盖职能分类
 * POST /api/skills/curate                 沉淀单个技能到保险箱
 * POST /api/skills/curate-batch           批量沉淀
 * POST /api/skills                        新建保险箱技能
 * PUT  /api/skills/:id                    编辑保险箱技能（整文件替换）
 * DELETE /api/skills/:id                  删除保险箱技能
 * GET  /api/skills/ai-classify/config     读取 AI 分类配置（apiKey 脱敏）
 * PUT  /api/skills/ai-classify/config     保存 AI 分类配置（apiKey 缺省保留旧值）
 * POST /api/skills/ai-classify            执行 AI 分类（部分成功语义）
 *
 * spec: skills-taxonomy.spec.md, add-skill-agent-write-management, add-skill-curation,
 *       设计文档/changes/add-skill-ai-classification/specs/skill-ai-classification.spec.md
 */

import { Hono } from 'hono';
import type { Context } from 'hono';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  listSkills,
  getSkillRawContent,
  overrideSkillFunction,
  overrideSkillFunctionsBatch,
  SKILL_FUNCTIONS,
  type SkillFs,
  type SkillFunction,
  type SkillOverrideStore,
  type SkillSources,
  type ListSkillsParams,
} from '../../core/skills-inventory.js';
import {
  createVaultSkill,
  updateVaultSkill,
  deleteVaultSkill,
  type SkillWriteFs,
} from '../../core/skill-write.js';
import { curateVaultSkill, curateVaultSkills } from '../../core/skill-curation.js';
import {
  classifySkillsWithAi,
  createAiLookup,
  AiConfigIncompleteError,
  type LlmClient,
} from '../../core/skill-ai-classification.js';
import {
  loadAiClassifyConfig,
  isAiConfigComplete,
  resolveAiConnectionTestConfig,
  saveAiClassifyConfig,
  toAiConfigView,
} from '../../core/ai-config.js';
import type { AiConfigStore } from '../../core/ai-config.js';
import type { AiClassifyCacheStore } from '../../core/skill-ai-cache.js';
import { getHubRoot } from '../../utils/paths.js';
import { nodeAgentFs } from '../lib/node-agent-fs.js';
import { nodeSkillWriteFs } from '../lib/node-skill-write-fs.js';
import { nodeSkillOverrideStore } from '../lib/node-skill-override-store.js';
import { nodeAiConfigStore, nodeAiCacheStore } from '../lib/node-ai-classify-store.js';
import { nodeSkillSummaryStore } from '../lib/node-skill-summary-store.js';
import { createOpenAiLlmClient } from '../lib/openai-llm-client.js';
import { buildWorkspacesOverview } from '../lib/node-workspaces.js';
import { toWriteErrorResponse } from '../lib/write-error.js';
import { toApiSkill, hubRelativePathOf } from '../lib/skill-api.js';
import { buildCatalogApiResponse } from '../lib/skill-catalog-api.js';
import {
  computeSkillContentHash,
  isDiagnosisSummaryStale,
  sanitizeDiagnosisSummary,
  sanitizeDiagnosisSummaries,
  type SkillDiagnosisSummary,
  type SkillDiagnosisSummaryStore,
} from '../../core/skill-diagnosis-summary.js';

/** 子集诊断上限（拍板：单次最多 100、预计超 50 次需二次确认、硬上限 200） */
export const SKILL_DIAGNOSE_LIMITS = { maxSelection: 100, confirmThreshold: 50, maxCalls: 200 } as const;

/** POST /api/skills/diagnose/estimate 响应（契约：refactor-skill-catalog api-contract.ts） */
export interface SkillDiagnoseEstimate {
  total: number;
  diagnosable: number;
  unDiagnosable: Array<{ id: string; name: string; reason: 'not-in-library' | 'missing-file' | 'not-found' }>;
  cacheHits: number;
  willCall: number;
  aiConfigured: boolean;
  mechanicalOnly: boolean;
  overSelectionLimit: boolean;
  overCallLimit: boolean;
  confirmRequired: boolean;
  limits: { maxSelection: number; confirmThreshold: number; maxCalls: number };
  /** 执行目标清单（T6 实现补充）：可诊断技能及其库内相对路径，前端据此逐条调用诊断 */
  targets: Array<{ id: string; name: string; hubRelativePath: string }>;
}

/** PUT /api/skills/diagnosis-summary 响应（部分成功语义） */
export interface PutSkillDiagnosisSummariesResponse {
  saved: number;
  rejected: Array<{ id: string; reason: 'not-found' | 'not-in-library' | 'invalid' }>;
}

export interface SkillsRouteDeps {
  fs: SkillFs;
  writeFs: SkillWriteFs;
  sources: SkillSources;
  store: SkillOverrideStore;
  /** AI 分类配置存储（可选；缺省用全局单例，测试可注入内存实现） */
  aiConfigStore?: AiConfigStore;
  /** AI 分类内容缓存（可选；缺省用全局单例） */
  aiCacheStore?: AiClassifyCacheStore;
  /** LLM 客户端（可选；缺省按配置现场构造 OpenAI 兼容客户端，测试注入 mock） */
  llmClient?: LlmClient;
  /** 技能诊断摘要存储（可选；缺省读 ~/.assetplex/skill-diagnosis-summaries.json） */
  summaryStore?: SkillDiagnosisSummaryStore;
  /** 动态解析工作区目录（设置变更即时生效）；缺省用静态 sources.workspaceDirs */
  resolveWorkspaceDirs?: () => string[];
}

/** 解析本机各技能来源根目录 */
export function defaultSkillSources(): SkillSources {
  const home = homedir();
  // Qoder 个人技能目录：国行版优先、回退国际版（与适配器 configDirCandidates 同一顺序），均不存在时不参与扫描
  const qoderUserSkillsDir =
    [join(home, '.qoder-cn', 'skills'), join(home, '.qoder', 'skills')].find((p) =>
      existsSync(p),
    ) ?? undefined;
  return {
    userSkillsDir: join(home, '.trae-cn', 'skills'),
    workbuddySkillsDir: join(home, '.workbuddy', 'skills'),
    qoderUserSkillsDir,
    builtinRoot: join(home, '.trae-cn', 'builtin'),
    builtinSkillsDir: join(home, '.trae-cn', 'builtin_skills'),
    pluginsRoot: join(home, '.trae-cn', 'plugins'),
    marketplaceSkillsDir: join(home, '.codebuddy', 'skills-marketplace', 'skills'),
    // 工作区目录由 resolveWorkspaceDirs 每请求动态解析；此处空数组仅作无 resolver 时的回退
    workspaceDirs: [],
    vaultSkillsDir: join(getHubRoot(), 'skills'),
  };
}

/** 创建技能路由（可注入依赖，便于测试） */
export function skillsRouteFactory(
  deps: SkillsRouteDeps = {
    fs: nodeAgentFs,
    writeFs: nodeSkillWriteFs,
    sources: defaultSkillSources(),
    store: nodeSkillOverrideStore,
    aiConfigStore: nodeAiConfigStore,
    aiCacheStore: nodeAiCacheStore,
    resolveWorkspaceDirs: () => buildWorkspacesOverview().workspaceDirs,
  },
): Hono {
  const routes = new Hono();
  const { fs, writeFs, sources, store } = deps;

  /** 每请求动态解析工作区目录（设置变更无需重启）；未注入时回退静态 sources */
  const currentSources = (): SkillSources =>
    deps.resolveWorkspaceDirs
      ? { ...sources, workspaceDirs: deps.resolveWorkspaceDirs() }
      : sources;

  /** AI 缓存查询（缓存未注入时为 undefined，盘点回退关键词兜底） */
  const aiLookup = deps.aiCacheStore ? createAiLookup(deps.aiCacheStore) : undefined;

  /** 列表与看板共用的筛选参数（非法值由 listSkills 校验后转 400） */
  const readListParams = (c: Context): ListSkillsParams => ({
    scope: (c.req.query('scope') as ListSkillsParams['scope']) ?? undefined,
    function: (c.req.query('function') as ListSkillsParams['function']) ?? undefined,
    provenance: (c.req.query('provenance') as ListSkillsParams['provenance']) ?? undefined,
    status: (c.req.query('status') as ListSkillsParams['status']) ?? undefined,
    search: c.req.query('search') ?? undefined,
  });

  /** 列出技能全貌（scope 视图预设 + provenance/status 过滤；计数随筛选联动） */
  routes.get('/', (c) => {
    try {
      const result = listSkills({
        fs,
        sources: currentSources(),
        store,
        aiLookup,
        params: readListParams(c),
      });
      return c.json({
        total: result.total,
        items: result.items.map(toApiSkill),
        countByFunction: result.countByFunction,
        countByProvenance: result.countByProvenance,
        countByStatus: result.countByStatus,
        countByScope: result.countByScope,
      });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  /**
   * 技能分类全貌看板：三组 + 九类 + 最近更新 + 上次体检摘要 + AI 归类成本。
   * 摘要/缓存局部读失败只降级对应字段（partial 标记），不 500 整页。
   */
  routes.get('/catalog', (c) => {
    try {
      const sourcesNow = currentSources();
      const listing = listSkills({ fs, sources: sourcesNow, store, aiLookup, params: readListParams(c) });
      return c.json(
        buildCatalogApiResponse({
          listing,
          fs,
          sources: sourcesNow,
          summaryStore: deps.summaryStore ?? nodeSkillSummaryStore,
          aiConfigStore: deps.aiConfigStore ?? nodeAiConfigStore,
          aiCacheStore: deps.aiCacheStore,
          generatedAt: new Date().toISOString(),
        }),
      );
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  /**
   * 子集诊断预估（refactor-skill-catalog T6）：零模型零写库。
   * 不可诊断项逐条给原因；AI 未配置时 willCall 恒 0、mechanicalOnly=true。
   */
  routes.post('/diagnose/estimate', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const rawIds = (body as { ids?: unknown } | null)?.ids;
    if (!Array.isArray(rawIds) || rawIds.length === 0) return c.json({ error: 'ids 必须是非空字符串数组' }, 400);
    const ids: string[] = [];
    for (const item of rawIds) {
      if (typeof item !== 'string' || item.trim() === '') return c.json({ error: 'ids 必须是非空字符串数组' }, 400);
      if (!ids.includes(item.trim())) ids.push(item.trim());
    }

    const sourcesNow = currentSources();
    const listing = listSkills({ fs, sources: sourcesNow, store, aiLookup });
    const byId = new Map(listing.items.map((skill) => [skill.id, skill]));
    const config = loadAiClassifyConfig(deps.aiConfigStore ?? nodeAiConfigStore);
    const aiConfigured = isAiConfigComplete(config);
    let summaries: Record<string, SkillDiagnosisSummary>;
    try {
      summaries = sanitizeDiagnosisSummaries((deps.summaryStore ?? nodeSkillSummaryStore).load());
    } catch {
      summaries = {};
    }

    const unDiagnosable: SkillDiagnoseEstimate['unDiagnosable'] = [];
    const targets: SkillDiagnoseEstimate['targets'] = [];
    let cacheHits = 0;
    for (const id of ids) {
      const skill = byId.get(id);
      if (skill === undefined) {
        unDiagnosable.push({ id, name: id, reason: 'not-found' });
        continue;
      }
      const hubRelativePath = hubRelativePathOf(skill.sourcePath, sourcesNow.vaultSkillsDir);
      if (hubRelativePath === null) {
        unDiagnosable.push({ id, name: skill.name, reason: 'not-in-library' });
        continue;
      }
      const content = fs.read(skill.sourcePath);
      if (content === null) {
        unDiagnosable.push({ id, name: skill.name, reason: 'missing-file' });
        continue;
      }
      targets.push({ id, name: skill.name, hubRelativePath });
      const record = summaries[hubRelativePath];
      if (record !== undefined && !isDiagnosisSummaryStale(record, computeSkillContentHash(content))) cacheHits += 1;
    }

    const willCall = aiConfigured ? targets.length - cacheHits : 0;
    const estimate: SkillDiagnoseEstimate = {
      total: ids.length,
      diagnosable: targets.length,
      unDiagnosable,
      cacheHits,
      willCall,
      aiConfigured,
      mechanicalOnly: !aiConfigured,
      overSelectionLimit: ids.length > SKILL_DIAGNOSE_LIMITS.maxSelection,
      overCallLimit: willCall > SKILL_DIAGNOSE_LIMITS.maxCalls,
      confirmRequired: willCall > SKILL_DIAGNOSE_LIMITS.confirmThreshold,
      limits: SKILL_DIAGNOSE_LIMITS,
      targets,
    };
    return c.json(estimate);
  });

  /**
   * 诊断摘要回写（refactor-skill-catalog T7）：服务端按当前正文算哈希，前端不回传。
   * 部分成功语义：非法 / 未入库条目进 rejected，其余照常写入。
   */
  routes.put('/diagnosis-summary', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const rawItems = (body as { items?: unknown } | null)?.items;
    if (!Array.isArray(rawItems)) return c.json({ error: 'items 必须是数组' }, 400);

    const sourcesNow = currentSources();
    const listing = listSkills({ fs, sources: sourcesNow, store, aiLookup });
    const byId = new Map(listing.items.map((skill) => [skill.id, skill]));
    const storeImpl = deps.summaryStore ?? nodeSkillSummaryStore;
    const records = sanitizeDiagnosisSummaries(storeImpl.load());
    const rejected: PutSkillDiagnosisSummariesResponse['rejected'] = [];
    let saved = 0;

    for (const raw of rawItems) {
      const item = raw as Record<string, unknown> | null;
      const id = item?.['id'];
      if (typeof id !== 'string') {
        rejected.push({ id: String(id ?? ''), reason: 'invalid' });
        continue;
      }
      const skill = byId.get(id);
      if (skill === undefined) {
        rejected.push({ id, reason: 'not-found' });
        continue;
      }
      const hubRelativePath = hubRelativePathOf(skill.sourcePath, sourcesNow.vaultSkillsDir);
      if (hubRelativePath === null) {
        rejected.push({ id, reason: 'not-in-library' });
        continue;
      }
      const content = fs.read(skill.sourcePath);
      const summary = content === null ? null : sanitizeDiagnosisSummary({ ...item, hubRelativePath, contentHash: computeSkillContentHash(content) });
      if (summary === null) {
        rejected.push({ id, reason: 'invalid' });
        continue;
      }
      records[hubRelativePath] = summary;
      saved += 1;
    }

    if (saved > 0) storeImpl.save(records);
    const response: PutSkillDiagnosisSummariesResponse = { saved, rejected };
    return c.json(response);
  });

  /** 手动覆盖职能分类 */
  routes.put('/:id/function', async (c) => {
    const id = decodeURIComponent(c.req.param('id'));
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const functionCategory = (body as { functionCategory?: unknown } | null)?.functionCategory;
    if (typeof functionCategory !== 'string' || !(SKILL_FUNCTIONS as string[]).includes(functionCategory)) {
      return c.json({ error: `无效职能，支持：${SKILL_FUNCTIONS.join(', ')}` }, 400);
    }

    try {
      const skill = overrideSkillFunction(id, functionCategory as SkillFunction, { fs, sources: currentSources(), store, aiLookup });
      if (!skill) {
        return c.json({ error: `技能不存在：${id}` }, 404);
      }
      return c.json({ skill: toApiSkill(skill) });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  /** 批量覆盖职能分类（ids 中磁盘已不存在的计入 missing，不影响其余） */
  routes.post('/function-batch', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const parsed = body as { ids?: unknown; functionCategory?: unknown } | null;
    if (!Array.isArray(parsed?.ids) || parsed.ids.some((id) => typeof id !== 'string')) {
      return c.json({ error: 'ids 必须是字符串数组' }, 400);
    }
    const ids = parsed.ids as string[];
    if (ids.length === 0) {
      return c.json({ error: 'ids 不能为空' }, 400);
    }
    const functionCategory = parsed.functionCategory;
    if (typeof functionCategory !== 'string' || !(SKILL_FUNCTIONS as string[]).includes(functionCategory)) {
      return c.json({ error: `无效职能，支持：${SKILL_FUNCTIONS.join(', ')}` }, 400);
    }
    try {
      const result = overrideSkillFunctionsBatch(ids, functionCategory as SkillFunction, { fs, sources: currentSources(), store, aiLookup });
      return c.json({ updated: result.updated.map(toApiSkill), missing: result.missing });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  /** 沉淀单个技能到保险箱（复制非 vault 技能并记录来源） */
  routes.post('/curate', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const parsed = body as { id?: unknown; name?: unknown } | null;
    if (typeof parsed?.id !== 'string' || parsed.id.trim() === '') {
      return c.json({ error: 'id 必须是非空字符串' }, 400);
    }
    if (parsed.name !== undefined && typeof parsed.name !== 'string') {
      return c.json({ error: 'name 必须是字符串' }, 400);
    }
    try {
      const skill = curateVaultSkill(
        { id: parsed.id, name: parsed.name as string | undefined },
        { fs: writeFs, sources: currentSources(), store },
      );
      return c.json({ skill: toApiSkill(skill) }, 201);
    } catch (err) {
      const { status, message } = toWriteErrorResponse(err);
      return c.json({ error: message }, status);
    }
  });

  /** 批量沉淀（部分成功语义：created 与 failed 分开返回，已成功不回滚） */
  routes.post('/curate-batch', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const parsed = body as { ids?: unknown } | null;
    if (!Array.isArray(parsed?.ids) || parsed.ids.some((id) => typeof id !== 'string')) {
      return c.json({ error: 'ids 必须是字符串数组' }, 400);
    }
    const ids = parsed.ids as string[];
    if (ids.length === 0) {
      return c.json({ error: 'ids 不能为空' }, 400);
    }
    try {
      const result = curateVaultSkills({ ids }, { fs: writeFs, sources: currentSources(), store });
      return c.json({ created: result.created.map(toApiSkill), failed: result.failed });
    } catch (err) {
      const { status, message } = toWriteErrorResponse(err);
      return c.json({ error: message }, status);
    }
  });

  /** 读取 AI 分类配置（apiKey 脱敏，只回传 hasApiKey） */
  routes.get('/ai-classify/config', (c) => {
    const config = loadAiClassifyConfig(deps.aiConfigStore ?? nodeAiConfigStore);
    return c.json(toAiConfigView(config));
  });

  /** 保存 AI 分类配置（校验失败 400 且不写入；apiKey 缺省保留旧值） */
  routes.put('/ai-classify/config', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const parsed = body as {
      baseUrl?: unknown;
      apiKey?: unknown;
      model?: unknown;
      diagnosisDepth?: unknown;
    } | null;
    if (typeof parsed?.baseUrl !== 'string' || typeof parsed?.model !== 'string') {
      return c.json({ error: 'baseUrl 与 model 必须是字符串' }, 400);
    }
    if (parsed.apiKey !== undefined && typeof parsed.apiKey !== 'string') {
      return c.json({ error: 'apiKey 必须是字符串或缺省（缺省保留旧值）' }, 400);
    }
    if (
      parsed.diagnosisDepth !== undefined &&
      parsed.diagnosisDepth !== 'quality' &&
      parsed.diagnosisDepth !== 'speed'
    ) {
      return c.json({ error: 'diagnosisDepth 只能是 quality 或 speed' }, 400);
    }
    try {
      const view = saveAiClassifyConfig(deps.aiConfigStore ?? nodeAiConfigStore, {
        baseUrl: parsed.baseUrl,
        apiKey: parsed.apiKey as string | undefined,
        model: parsed.model,
        ...(parsed.diagnosisDepth === undefined
          ? {}
          : { diagnosisDepth: parsed.diagnosisDepth as 'quality' | 'speed' }),
      });
      return c.json(view);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  /** 连通性测试：支持草稿覆盖（apiKey 留空沿用已保存值），只发一次最小请求 */
  routes.post('/ai-classify/test', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const parsed = (body ?? {}) as { baseUrl?: unknown; apiKey?: unknown; model?: unknown };
    if (
      (parsed.baseUrl !== undefined && typeof parsed.baseUrl !== 'string') ||
      (parsed.apiKey !== undefined && typeof parsed.apiKey !== 'string') ||
      (parsed.model !== undefined && typeof parsed.model !== 'string')
    ) {
      return c.json({ error: 'baseUrl/apiKey/model 必须是字符串或缺省' }, 400);
    }

    let config: ReturnType<typeof resolveAiConnectionTestConfig>;
    try {
      config = resolveAiConnectionTestConfig(
        loadAiClassifyConfig(deps.aiConfigStore ?? nodeAiConfigStore),
        {
          baseUrl: parsed.baseUrl as string | undefined,
          apiKey: parsed.apiKey as string | undefined,
          model: parsed.model as string | undefined,
        },
      );
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }

    // 测试是用户点了按钮在等结果，超时压短且不重试
    const llm =
      deps.llmClient ??
      createOpenAiLlmClient(config, 15_000, {
        maxRetries: 0,
        baseDelayMs: 0,
        sleep: () => Promise.resolve(),
      });
    const startedAt = Date.now();
    try {
      await llm.chat({ system: '你是连通性测试助手。', user: '请只回复 OK' });
      return c.json({ ok: true, latencyMs: Date.now() - startedAt, model: config.model });
    } catch (err) {
      return c.json({
        ok: false,
        latencyMs: Date.now() - startedAt,
        model: config.model,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  });

  /** 执行 AI 分类（部分成功语义；配置未就绪 400；失败明细不写缓存） */
  routes.post('/ai-classify', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const parsed = body as { ids?: unknown } | null;
    if (parsed?.ids !== undefined && (!Array.isArray(parsed.ids) || parsed.ids.some((id) => typeof id !== 'string'))) {
      return c.json({ error: 'ids 必须是字符串数组或缺省' }, 400);
    }
    const ids = parsed?.ids as string[] | undefined;

    const aiConfigStore = deps.aiConfigStore ?? nodeAiConfigStore;
    const aiCacheStore = deps.aiCacheStore ?? nodeAiCacheStore;
    const config = loadAiClassifyConfig(aiConfigStore);
    const llm = deps.llmClient ?? createOpenAiLlmClient(config);

    try {
      const result = await classifySkillsWithAi(
        { ids },
        { fs, sources: currentSources(), store, cache: aiCacheStore, llm, config },
      );
      return c.json({ ...result, classified: result.classified.map(toApiSkill) });
    } catch (err) {
      if (err instanceof AiConfigIncompleteError) {
        return c.json({ error: err.message }, 400);
      }
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 500);
    }
  });

  /** 新建保险箱技能（vault skills/<name>/SKILL.md） */
  routes.post('/', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const parsed = body as { name?: unknown; description?: unknown; content?: unknown } | null;
    if (typeof parsed?.name !== 'string') {
      return c.json({ error: 'name 必须是字符串' }, 400);
    }
    if (typeof parsed?.content !== 'string') {
      return c.json({ error: 'content 必须是字符串' }, 400);
    }
    if (parsed.description !== undefined && typeof parsed.description !== 'string') {
      return c.json({ error: 'description 必须是字符串' }, 400);
    }
    try {
      const skill = createVaultSkill(
        { name: parsed.name, description: parsed.description, content: parsed.content },
        { fs: writeFs, sources: currentSources(), store },
      );
      return c.json({ skill: toApiSkill(skill) }, 201);
    } catch (err) {
      const { status, message } = toWriteErrorResponse(err);
      return c.json({ error: message }, status);
    }
  });

  /** 编辑保险箱技能（整文件替换 SKILL.md） */
  routes.put('/:id', async (c) => {
    const id = decodeURIComponent(c.req.param('id'));
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const content = (body as { content?: unknown } | null)?.content;
    if (typeof content !== 'string') {
      return c.json({ error: 'content 必须是字符串' }, 400);
    }
    try {
      const skill = updateVaultSkill(id, content, { fs: writeFs, sources: currentSources(), store });
      return c.json({ skill: toApiSkill(skill) });
    } catch (err) {
      const { status, message } = toWriteErrorResponse(err);
      return c.json({ error: message }, status);
    }
  });

  /** 删除保险箱技能（整个 skills/<name>/ 目录） */
  routes.delete('/:id', (c) => {
    const id = decodeURIComponent(c.req.param('id'));
    try {
      deleteVaultSkill(id, { fs: writeFs, sources: currentSources(), store });
      return c.json({ success: true });
    } catch (err) {
      const { status, message } = toWriteErrorResponse(err);
      return c.json({ error: message }, status);
    }
  });

  /** 单个技能详情（元信息 + SKILL.md 原文） */
  routes.get('/:id', (c) => {
    const id = decodeURIComponent(c.req.param('id'));
    const result = getSkillRawContent(id, { fs, sources: currentSources(), store, aiLookup });
    if (!result) {
      return c.json({ error: `技能不存在：${id}` }, 404);
    }
    return c.json({ skill: toApiSkill(result.skill), rawContent: result.rawContent });
  });

  return routes;
}

/** 默认路由（真实文件系统 + 持久化覆盖存储） */
export const skillsRoutes = skillsRouteFactory();
