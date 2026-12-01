/**
 * 资产 API 路由
 *
 * 提供资产列表查询、单资产详情、创建/更新/删除、分发配置等接口。
 * 对应 api-contract: ListAssetsApi, GetAssetApi, CreateAssetApi, UpdateAssetApi 等
 *
 * 清单扩展（redesign-asset-lifecycle T10）：分布摘要复用分发索引、诊断角标复用
 * 治理快照只读缓存、技能职能复用技能清单缓存；三者都不在请求内调用 LLM。
 */

import { Hono } from 'hono';
import {
  listAssets,
  getAsset,
  type Asset,
  type AssetCategory,
  type ListAssetsParams,
  type ListAssetsResult,
} from '../../core/assets.js';
import { createHubFile, writeHubFile } from '../../core/hub-files.js';
import { ASSET_CATEGORIES } from '../../core/assets.js';
import { getDistributions } from '../lib/distribution-context.js';
import type { DistributionIndexResponse } from '../../core/distribution-index.js';
import { createGovernanceSnapshot, type GovernanceSnapshot } from '../lib/governance-snapshot.js';
import type { GovernanceAssetInput } from '../../core/governance-health.js';
import { listSkills, type SkillFunction, type SkillInfo } from '../../core/skills-inventory.js';
import { deriveInLibrary } from '../../core/skill-provenance.js';
import { createAiLookup } from '../../core/skill-ai-classification.js';
import { defaultSkillSources } from './skills.js';
import { nodeAgentFs } from '../lib/node-agent-fs.js';
import { nodeAiCacheStore } from '../lib/node-ai-classify-store.js';
import { nodeSkillOverrideStore } from '../lib/node-skill-override-store.js';
import { hubRelativePathOf } from '../lib/skill-api.js';
import { hubContext } from '../lib/hub-context.js';

/** 工具连接状态（与 /api/tools、/api/distributions/tools 同一份适配器与配置） */
export interface AssetToolState {
  toolId: string;
  toolName: string;
  enabled: boolean;
  installed: boolean;
}

/** 未同步原因闭集：未选择 / 该工具不支持此类别 / 同步失败 */
export type AssetDistributionReason = 'not_selected' | 'unsupported' | 'failed';

export interface AssetDistributionTool {
  toolId: string;
  toolName: string;
  synced: boolean;
  /** synced=true 时为 null；不编造「未分发」 */
  reason: AssetDistributionReason | null;
}

/** 分布摘要：数字与分发页同源，前端不再二次拼装 */
export interface AssetDistributionSummary {
  synced: number;
  total: number;
  tools: AssetDistributionTool[];
  /** 分发索引有工具判定失败，界面须提示数字可能不完整 */
  partial: boolean;
}

export interface AssetDiagnosisBadge {
  state: 'not_diagnosed' | 'ok' | 'issues' | 'unavailable';
  label: string;
  issueCount: number | null;
}

/**
 * 清单来源（沉淀口径）：我的资产箱 / 内置 / 插件 / 项目 / 市场 / 未知。
 * 只从技能清单的 `origin` + `source` 前缀推导；推导不出时用 unknown，不按路径猜。
 */
export type AssetOrigin = 'vault' | 'builtin' | 'plugin' | 'project' | 'marketplace' | 'unknown';

/** 技能清单里与资产清单相关的只读字段 */
export interface AssetSkillMeta {
  functionCategory: SkillFunction;
  origin: AssetOrigin;
}

/** 把技能沉淀来源映射为清单来源；非 vault 原样保留，vault 看 source 前缀 */
export function assetOriginOfSkill(skill: Pick<SkillInfo, 'origin' | 'source'>): AssetOrigin {
  if (skill.origin !== 'vault') {
    if (
      skill.origin === 'builtin' ||
      skill.origin === 'plugin' ||
      skill.origin === 'project' ||
      skill.origin === 'marketplace'
    ) {
      return skill.origin;
    }
    return 'vault'; // personal 已在箱内，不另立来源
  }
  const source = skill.source ?? '';
  if (source.startsWith('builtin:')) return 'builtin';
  if (source.startsWith('plugin:')) return 'plugin';
  if (source.startsWith('project:')) return 'project';
  if (source.startsWith('marketplace:') || source.startsWith('github:')) return 'marketplace';
  if (source.startsWith('personal:')) return 'vault';
  return source.length === 0 ? 'vault' : 'unknown';
}

/** 清单行：在 Asset 上增量扩展四个只读字段，旧消费者无需改动 */
export interface AssetListItem extends Asset {
  /** 职能仅技能行有值；非技能行一律 null（界面显示「—」） */
  functionCategory: SkillFunction | null;
  /** 来源：技能按沉淀溯源，非技能为 vault；读不到技能清单时技能行为 unknown */
  origin: AssetOrigin;
  distribution: AssetDistributionSummary | null;
  diagnosis: AssetDiagnosisBadge;
}

export interface ListAssetsResponse {
  items: AssetListItem[];
  total: number;
}

/** 路由依赖（全部可注入；缺省走 Hub 单例与只读缓存） */
export interface AssetsRouteDeps {
  listAssets?: (params: ListAssetsParams) => Promise<ListAssetsResult>;
  getDistributions?: () => Promise<DistributionIndexResponse>;
  loadGovernanceSnapshot?: () => Promise<GovernanceSnapshot>;
  getSkills?: () => Promise<Map<string, AssetSkillMeta>>;
  getToolStates?: () => Promise<AssetToolState[]>;
}

type Settled<T> = { ok: true; value: T } | { ok: false };

async function tryLoad<T>(load: () => Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: true, value: await load() };
  } catch {
    return { ok: false };
  }
}

/**
 * 分布口径：已连接（已安装）工具里状态为 synced 的数量 / 已连接工具总数。
 * 逐工具原因只从分发索引判定——与分发页共用同一份真值，不出现两处不一致。
 */
export function buildDistributionSummary(
  assetId: string,
  index: DistributionIndexResponse['index'],
  tools: readonly AssetToolState[],
  failedTools: readonly string[],
): AssetDistributionSummary {
  const rows: AssetDistributionTool[] = [];
  let synced = 0;
  for (const tool of tools) {
    if (!tool.installed) continue; // 未安装不算「已连接」，不进分母
    const entry = index[assetId]?.find((item) => item.toolId === tool.toolId);
    let rowSynced = false;
    let reason: AssetDistributionReason | null = null;
    if (failedTools.includes(tool.toolId)) {
      reason = 'failed';
    } else if (entry?.status === 'synced') {
      rowSynced = true;
    } else if (entry?.status === 'not_enabled') {
      reason = 'not_selected';
    } else if (entry === undefined) {
      // statusForAsset 对该工具返回 null：它不接收此类资产
      reason = 'unsupported';
    } else {
      // pending / conflict / not_installed：已选择且支持，但未同步成功
      reason = 'failed';
    }
    if (rowSynced) synced += 1;
    rows.push({ toolId: tool.toolId, toolName: tool.toolName, synced: rowSynced, reason });
  }
  return { synced, total: rows.length, tools: rows, partial: failedTools.length > 0 };
}

/** 角标口径：快照里没有该资产 = 未诊断；快照整体读不到 = 不可用（不冒充未诊断） */
export function buildDiagnosisBadge(
  hubPath: string,
  assetByPath: ReadonlyMap<string, GovernanceAssetInput> | null,
): AssetDiagnosisBadge {
  if (assetByPath === null) {
    return { state: 'unavailable', label: '诊断暂不可用', issueCount: null };
  }
  const found = assetByPath.get(hubPath);
  if (found === undefined) {
    return { state: 'not_diagnosed', label: '未诊断', issueCount: null };
  }
  // 规则 findings 存在时它就是规范性真值，不再叠加机械/语义项（与治理评分同口径）
  const count =
    found.findings !== undefined
      ? found.findings.filter((finding) => !finding.ignored).length
      : found.mechanicalIssues.length + found.semanticIssues.length;
  return count === 0
    ? { state: 'ok', label: '正常', issueCount: 0 }
    : { state: 'issues', label: `${count} 项问题`, issueCount: count };
}

/** 治理快照只读实例：load() 不带 force，命中 30 秒缓存；语义结论只查医生缓存 */
const governanceSnapshot = createGovernanceSnapshot();

/** 技能只读元数据（职能 + 来源）：手动覆盖 > AI 缓存 > 关键词兜底，不创建 LLM 客户端 */
async function nodeSkillMeta(): Promise<Map<string, AssetSkillMeta>> {
  const sources = defaultSkillSources();
  const listing = listSkills({
    fs: nodeAgentFs,
    sources,
    store: nodeSkillOverrideStore,
    aiLookup: createAiLookup(nodeAiCacheStore),
  });
  const metas = new Map<string, AssetSkillMeta>();
  for (const skill of listing.items) {
    if (!deriveInLibrary(skill.origin)) continue;
    const hubPath = hubRelativePathOf(skill.sourcePath, sources.vaultSkillsDir);
    if (hubPath !== null) {
      metas.set(hubPath, {
        functionCategory: skill.functionCategory,
        origin: assetOriginOfSkill(skill),
      });
    }
  }
  return metas;
}

/** 工具连接状态：适配器 detect（只读）+ hub.toml 的 enabled 开关 */
async function nodeToolStates(): Promise<AssetToolState[]> {
  const config = hubContext.getConfig();
  const toolConfig = config.tools as Record<string, { enabled?: boolean } | undefined>;
  return Promise.all(
    hubContext.getAllAdapters().map(async (adapter) => {
      let installed = false;
      try {
        installed = (await adapter.detect()).installed;
      } catch {
        installed = false;
      }
      return {
        toolId: adapter.name,
        toolName: adapter.displayName,
        enabled: toolConfig[adapter.name]?.enabled ?? false,
        installed,
      };
    }),
  );
}

const DEFAULT_DEPS: Required<AssetsRouteDeps> = {
  listAssets,
  getDistributions,
  loadGovernanceSnapshot: () => governanceSnapshot.load(),
  getSkills: nodeSkillMeta,
  getToolStates: nodeToolStates,
};

/** 创建资产路由（依赖可注入，测试无需触碰真实 Hub） */
export function createAssetsRoutes(overrides: AssetsRouteDeps = {}): Hono {
  const deps: Required<AssetsRouteDeps> = { ...DEFAULT_DEPS, ...overrides };
  const routes = new Hono();

  /** 列出资产（含分布 / 诊断 / 职能三个只读扩展字段） */
  routes.get('/', async (c) => {
    const category = c.req.query('category') as AssetCategory | undefined;
    const search = c.req.query('search');

    const validCategories: readonly AssetCategory[] = ASSET_CATEGORIES;
    if (category && !validCategories.includes(category)) {
      return c.json({ error: `无效类别：${category}，支持：${validCategories.join(', ')}` }, 400);
    }

    const [listed, dist, snapshot, skills, tools] = await Promise.all([
      tryLoad(() => deps.listAssets({ category, search })),
      tryLoad(() => deps.getDistributions()),
      tryLoad(() => deps.loadGovernanceSnapshot()),
      tryLoad(() => deps.getSkills()),
      tryLoad(() => deps.getToolStates()),
    ]);
    if (!listed.ok) return c.json({ error: '资产清单读取失败' }, 500);

    const snapshotMap =
      snapshot.ok
        ? new Map(snapshot.value.assets.map((item) => [item.hubRelativePath, item]))
        : null;
    const skillMap = skills.ok ? skills.value : null;

    const items: AssetListItem[] = listed.value.items.map((item: Asset) => {
      const meta = item.category === 'skill' && skillMap ? skillMap.get(item.hubPath) : undefined;
      return {
        ...item,
        functionCategory: item.category === 'skill' ? meta?.functionCategory ?? null : null,
        origin: item.category === 'skill' ? (skillMap ? meta?.origin ?? 'vault' : 'unknown') : 'vault',
        distribution:
          dist.ok && tools.ok
            ? buildDistributionSummary(item.id, dist.value.index, tools.value, dist.value.failedTools)
            : null,
        diagnosis: buildDiagnosisBadge(item.hubPath, snapshotMap),
      };
    });
    const response: ListAssetsResponse = { items, total: listed.value.total };
    return c.json(response);
  });

  /** 获取单个资产详情 */
  routes.get('/:id{.+}', async (c) => {
    const id = c.req.param('id');
    if (!id) return c.json({ error: '缺少资产ID' }, 400);
    const hubPath = decodeURIComponent(id);
    const asset = await getAsset(hubPath);
    if (!asset) return c.json({ error: `资产不存在：${hubPath}` }, 404);
    return c.json(asset);
  });

  /** 创建新资产 */
  routes.post('/', async (c) => {
    const body = await c.req.json<{ name: string; category: AssetCategory; content: string }>();
    if (!body.name || !body.category || typeof body.content !== 'string') {
      return c.json({ error: '必须提供 name、category、content 字段' }, 400);
    }
    const validCategories: readonly AssetCategory[] = ASSET_CATEGORIES;
    if (!validCategories.includes(body.category)) {
      return c.json({ error: `无效类别：${body.category}` }, 400);
    }
    const dirMap: Record<AssetCategory, string> = {
      identity: 'identity',
      skill: 'skills',
      rule: 'rules',
      mcp: 'mcp',
      memory: 'memory',
    };
    const ext = body.category === 'mcp' ? '.json' : '.md';
    const hubPath = `${dirMap[body.category]}/${body.name}${ext}`;
    try {
      createHubFile(hubPath, body.content);
      const asset = await getAsset(hubPath);
      return c.json({ asset }, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  /** 更新资产内容 */
  routes.put('/:id{.+}', async (c) => {
    const id = c.req.param('id');
    const hubPath = decodeURIComponent(id);
    const body = await c.req.json<{ content: string }>();
    if (typeof body.content !== 'string') {
      return c.json({ error: '必须提供 content 字段' }, 400);
    }
    try {
      writeHubFile(hubPath, body.content);
      const asset = await getAsset(hubPath);
      return c.json({ asset });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  return routes;
}

/** 默认路由实例（index.ts 继续按原方式挂载，无需改动装配） */
export const assetsRoutes = createAssetsRoutes();
