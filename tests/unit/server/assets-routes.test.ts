/**
 * GET /api/assets 清单扩展（redesign-asset-lifecycle T10）
 *
 * spec: 设计文档/changes/redesign-asset-lifecycle/specs/asset-lifecycle.spec.md
 * - D1：诊断角标（问题数 / 正常 / 未诊断），非技能行职能为「—」（接口用 null 表示）
 * - D2：分布 synced/total + 逐工具原因；口径与分发索引同源，不在前端二次拼装
 *
 * 全局口径：请求内不调用 LLM、不强制刷新分发索引 / 治理快照。
 */

import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import {
  createAssetsRoutes,
  assetOriginOfSkill,
  type AssetSkillMeta,
  type AssetToolState,
  type AssetsRouteDeps,
} from '../../../src/server/routes/assets.js';
import type { Asset, ListAssetsResult } from '../../../src/core/assets.js';
import type { DistributionIndexResponse } from '../../../src/core/distribution-index.js';
import type { GovernanceAssetInput, GovernanceHealth } from '../../../src/core/governance-health.js';
import type { GovernanceSnapshot } from '../../../src/server/lib/governance-snapshot.js';
import type { DiagnosisIssue } from '../../../src/core/types.js';

const RULE = 'rules/demo-rule.md';
const SKILL = 'skills/demo-skill/SKILL.md';
const MCP = 'mcp/demo.mcp.json';

function asset(id: string, category: Asset['category']): Asset {
  return {
    id,
    name: id.split('/').pop() ?? id,
    category,
    hubPath: id,
    source: 'manual',
    lastModifiedAt: '2026-11-29T00:00:00.000Z',
    size: 12,
    distributions: [],
  };
}

const ASSETS: Asset[] = [asset(RULE, 'rule'), asset(SKILL, 'skill'), asset(MCP, 'mcp')];

const TOOLS: AssetToolState[] = [
  { toolId: 'trae-cn', toolName: 'TRAE', enabled: true, installed: true },
  { toolId: 'claude-code', toolName: 'Claude Code', enabled: true, installed: true },
  { toolId: 'codex', toolName: 'Codex', enabled: true, installed: true },
];

function distribution(index: DistributionIndexResponse['index']): DistributionIndexResponse {
  return {
    generatedAt: '2026-11-29T00:00:00.000Z',
    partial: false,
    failedTools: [],
    projectTools: [],
    index,
    cached: true,
  };
}

const health = (assets: GovernanceAssetInput[]): GovernanceHealth => ({
  score: 60,
  grade: 'needs-attention',
  totalAssets: assets.length,
  dimensions: [],
  qualityMode: 'mechanical-only',
  computedAt: '2026-11-29T00:00:00.000Z',
  cached: true,
});

function snapshot(assets: GovernanceAssetInput[]): GovernanceSnapshot {
  return { health: health(assets), assets, groups: [] };
}

function healthAsset(path: string, issues: DiagnosisIssue[]): GovernanceAssetInput {
  return {
    kind: 'rule',
    hubRelativePath: path,
    name: path.split('/').pop() ?? path,
    mechanicalIssues: issues,
    semanticIssues: [],
    semanticEvaluated: false,
    distributions: [],
  };
}

const issue = (criterion: string): DiagnosisIssue => ({
  severity: 'warning',
  criterion,
  finding: `发现：${criterion}`,
  suggestion: '建议修正',
  fixable: true,
});

interface ListBody {
  total: number;
  items: Array<{
    id: string;
    category: string;
    origin: string;
    functionCategory: string | null;
    distribution: {
      synced: number;
      total: number;
      tools: Array<{ toolId: string; toolName: string; synced: boolean; reason: string | null }>;
      partial: boolean;
    } | null;
    diagnosis: { state: string; label: string; issueCount: number | null } | null;
  }>;
}

function harness(deps: AssetsRouteDeps = {}): Hono {
  const app = new Hono();
  app.route(
    '/api/assets',
    createAssetsRoutes({
      listAssets: async () => ({ items: ASSETS, total: ASSETS.length }),
      getDistributions: async () => distribution({}),
      loadGovernanceSnapshot: async () => snapshot([]),
      getSkills: async () =>
        new Map<string, AssetSkillMeta>([[SKILL, { functionCategory: 'writing', origin: 'vault' }]]),
      getToolStates: async () => TOOLS,
      ...deps,
    }),
  );
  return app;
}

async function getList(app: Hono): Promise<ListBody> {
  const res = await app.request('/api/assets');
  expect(res.status).toBe(200);
  return (await res.json()) as ListBody;
}

describe('GET /api/assets 分布摘要', () => {
  it('synced/total 与逐工具原因来自分发索引，口径与分发页一致', async () => {
    const getDistributions = vi.fn(async () =>
      distribution({
        [RULE]: [
          { toolId: 'trae-cn', toolName: 'TRAE', status: 'synced' },
          { toolId: 'claude-code', toolName: 'Claude Code', status: 'synced' },
          { toolId: 'codex', toolName: 'Codex', status: 'pending' },
        ],
        [SKILL]: [
          { toolId: 'trae-cn', toolName: 'TRAE', status: 'synced' },
          { toolId: 'codex', toolName: 'Codex', status: 'conflict' },
        ],
        [MCP]: [],
      }),
    );
    const app = harness({ getDistributions });
    const body = await getList(app);
    const rule = body.items.find((item) => item.id === RULE);
    expect(rule?.distribution).toMatchObject({ synced: 2, total: 3 });
    expect(rule?.distribution?.tools).toEqual([
      { toolId: 'trae-cn', toolName: 'TRAE', synced: true, reason: null },
      { toolId: 'claude-code', toolName: 'Claude Code', synced: true, reason: null },
      { toolId: 'codex', toolName: 'Codex', synced: false, reason: 'failed' },
    ]);
    const skill = body.items.find((item) => item.id === SKILL);
    expect(skill?.distribution).toMatchObject({ synced: 1, total: 3 });
    expect(skill?.distribution?.tools.find((tool) => tool.toolId === 'claude-code')?.reason).toBe(
      'unsupported',
    );
    const mcpAsset = body.items.find((item) => item.id === MCP);
    expect(mcpAsset?.distribution?.synced).toBe(0);
    expect(mcpAsset?.distribution?.tools.every((tool) => tool.reason === 'unsupported')).toBe(true);
    expect(getDistributions).toHaveBeenCalledTimes(1);
  });

  it('安装但未启用的工具给出「未选择」原因，不伪装成不支持', async () => {
    const app = harness({
      getToolStates: async () => [
        ...TOOLS.slice(0, 2),
        { toolId: 'codex', toolName: 'Codex', enabled: false, installed: true },
      ],
      getDistributions: async () =>
        distribution({
          [RULE]: [
            { toolId: 'trae-cn', toolName: 'TRAE', status: 'synced' },
            { toolId: 'claude-code', toolName: 'Claude Code', status: 'pending' },
            { toolId: 'codex', toolName: 'Codex', status: 'not_enabled' },
          ],
        }),
    });
    const body = await getList(app);
    const codex = body.items
      .find((item) => item.id === RULE)
      ?.distribution?.tools.find((tool) => tool.toolId === 'codex');
    expect(codex?.reason).toBe('not_selected');
  });

  it('分发索引读取失败时 summary 为 null，不编造 synced/total', async () => {
    const app = harness({
      getDistributions: async () => {
        throw new Error('索引暂不可用');
      },
    });
    const body = await getList(app);
    expect(body.items).toHaveLength(3);
    expect(body.items.every((item) => item.distribution === null)).toBe(true);
  });
});

describe('GET /api/assets 诊断角标', () => {
  it('有问题报数量、无问题报「正常」、快照里没有报「未诊断」', async () => {
    const app = harness({
      loadGovernanceSnapshot: async () =>
        snapshot([
          healthAsset(RULE, [issue('格式'), issue('引用')]),
          healthAsset(SKILL, []),
        ]),
    });
    const body = await getList(app);
    const byId = new Map(body.items.map((item) => [item.id, item]));
    expect(byId.get(RULE)?.diagnosis).toEqual({
      state: 'issues',
      label: '2 项问题',
      issueCount: 2,
    });
    expect(byId.get(SKILL)?.diagnosis).toEqual({ state: 'ok', label: '正常', issueCount: 0 });
    expect(byId.get(MCP)?.diagnosis).toEqual({
      state: 'not_diagnosed',
      label: '未诊断',
      issueCount: null,
    });
  });

  it('快照读取失败时角标为不可用，不冒充「未诊断」', async () => {
    const app = harness({
      loadGovernanceSnapshot: async () => {
        throw new Error('快照暂不可用');
      },
    });
    const body = await getList(app);
    expect(body.items.every((item) => item.diagnosis?.state === 'unavailable')).toBe(true);
  });

  it('治理快照只读加载，不强制刷新、不触发模型调用', async () => {
    const loadGovernanceSnapshot = vi.fn(async () => snapshot([]));
    const getDistributions = vi.fn(async () => distribution({}));
    const app = harness({ loadGovernanceSnapshot, getDistributions });
    await getList(app);
    expect(loadGovernanceSnapshot).toHaveBeenCalledTimes(1);
    expect(loadGovernanceSnapshot).toHaveBeenCalledWith();
    expect(getDistributions).toHaveBeenCalledWith();
  });
});

describe('GET /api/assets 职能字段', () => {
  it('技能行返回职能，非技能行返回 null 不伪造', async () => {
    const body = await getList(harness());
    const byId = new Map(body.items.map((item) => [item.id, item]));
    expect(byId.get(SKILL)?.functionCategory).toBe('writing');
    expect(byId.get(RULE)?.functionCategory).toBeNull();
    expect(byId.get(MCP)?.functionCategory).toBeNull();
  });
});

describe('GET /api/assets 来源字段', () => {
  it('技能按沉淀溯源映射，非技能为我的资产箱', async () => {
    const app = harness({
      getSkills: async () =>
        new Map<string, AssetSkillMeta>([
          [SKILL, { functionCategory: 'writing', origin: 'marketplace' }],
        ]),
    });
    const body = await getList(app);
    const byId = new Map(body.items.map((item) => [item.id, item]));
    expect(byId.get(SKILL)?.origin).toBe('marketplace');
    expect(byId.get(RULE)?.origin).toBe('vault');
    expect(byId.get(MCP)?.origin).toBe('vault');
  });

  it('技能清单读取失败时技能行标未知，不冒充我的资产箱', async () => {
    const app = harness({
      getSkills: async () => {
        throw new Error('skills unavailable');
      },
    });
    const body = await getList(app);
    const byId = new Map(body.items.map((item) => [item.id, item]));
    expect(byId.get(SKILL)?.origin).toBe('unknown');
    expect(byId.get(RULE)?.origin).toBe('vault');
  });

  it('assetOriginOfSkill 只认沉淀前缀，推导不出用 unknown', () => {
    expect(assetOriginOfSkill({ origin: 'vault', source: 'builtin:/x' })).toBe('builtin');
    expect(assetOriginOfSkill({ origin: 'vault', source: 'plugin:/x' })).toBe('plugin');
    expect(assetOriginOfSkill({ origin: 'vault', source: 'project:/x' })).toBe('project');
    expect(assetOriginOfSkill({ origin: 'vault', source: 'marketplace:/x' })).toBe('marketplace');
    expect(assetOriginOfSkill({ origin: 'vault', source: 'github:/x' })).toBe('marketplace');
    expect(assetOriginOfSkill({ origin: 'vault', source: 'personal:/x' })).toBe('vault');
    expect(assetOriginOfSkill({ origin: 'vault' })).toBe('vault');
    expect(assetOriginOfSkill({ origin: 'vault', source: 'mystery:/x' })).toBe('unknown');
  });
});
