/**
 * 装配视图 API（redesign-asset-lifecycle T7-T8）
 *
 * GET /api/assembly?tool=<id>
 * - 省略或 vault：资产箱六层视图
 * - 工具 id：只返回分发索引中已同步的条目，未声明层保持 unknown
 */

import { Hono } from 'hono';
import type { ToolAdapter } from '../../core/adapters/base.js';
import { loadCachedAssemblyAssets } from '../../core/assembly-cache.js';
import { getAsset, listAssets } from '../../core/assets.js';
import { readDocument } from '../../core/diagnosis-evidence.js';
import { getToolLayerProfile, type ToolLayerProfile } from '../../core/assembly-profile.js';
import {
  buildAssemblyView,
  type AssemblyAsset,
  type AssemblyResource,
} from '../../core/assembly-view.js';
import { isBinaryFile } from '../../core/binary-detect.js';
import {
  getDistributionIndex,
  type DistributionIndexResponse,
} from '../../core/distribution-index.js';
import { listHubFiles, readHubFile } from '../../core/hub-files.js';
import { loadDistributionDeps } from '../lib/distribution-context.js';
import { hubContext } from '../lib/hub-context.js';

export interface AssemblyRouteDeps {
  loadAssets: () => Promise<AssemblyAsset[]>;
  getDistributionIndex: () => Promise<DistributionIndexResponse>;
  listAdapters: () => ToolAdapter[];
  /** 当前时间（毫秒），测试可注入以验证 30 秒过期语义 */
  now?: () => number;
}

const VAULT_PROFILE: ToolLayerProfile = {
  identity: { support: 'supported' },
  memory: { support: 'supported' },
  catalog: { support: 'supported' },
  tools: { support: 'supported' },
  body: { support: 'supported' },
  deep: { support: 'supported' },
};

function resourcesBySkill(): Map<string, AssemblyResource[]> {
  const result = new Map<string, AssemblyResource[]>();
  for (const file of listHubFiles('skills')) {
    const match = /^skills\/([^/]+)\/(references|scripts|assets)\/(.+)$/.exec(file.relativePath);
    if (!match) continue;
    const parentId = `skills/${match[1]}/SKILL.md`;
    const resources = result.get(parentId) ?? [];
    const binary = isBinaryFile(file.absolutePath);
    const data = binary ? null : readHubFile(file.relativePath);
    resources.push({
      id: file.relativePath,
      name: file.relativePath.split('/').pop() ?? file.relativePath,
      path: file.absolutePath,
      content: data?.content ?? null,
    });
    result.set(parentId, resources);
  }
  return result;
}

/** 读取资产箱清单与正文；只列文件，不触发工具全量扫描。 */
async function loadAssemblyAssets(): Promise<AssemblyAsset[]> {
  const { items } = await listAssets();
  const resources = resourcesBySkill();
  const assets: AssemblyAsset[] = [];
  for (const item of items) {
    const detail = await getAsset(item.hubPath);
    const content = detail?.content ?? null;
    assets.push({
      id: item.id,
      name: item.name,
      category: item.category,
      path: item.hubPath,
      content,
      description: content === null ? null : readDocument(content).frontmatter.fields.description ?? '',
      ...(item.category === 'memory' ? { memoryKind: 'file' as const } : {}),
      ...(item.category === 'skill' ? { resources: resources.get(item.id) ?? [] } : {}),
    });
  }
  return assets;
}

export function assemblyRoutesFactory(deps: AssemblyRouteDeps): Hono {
  const routes = new Hono();

  routes.get('/', async (c) => {
    const requested = c.req.query('tool');
    const toolId = requested === undefined || requested === '' ? 'vault' : requested;
    let tool = { id: 'vault', name: '我的资产箱' };
    let profile = VAULT_PROFILE;

    if (toolId !== 'vault') {
      const adapter = deps.listAdapters().find((candidate) => candidate.name === toolId);
      if (!adapter) {
        return c.json({ error: `未知工具：${toolId}` }, 404);
      }
      tool = { id: adapter.name, name: adapter.displayName };
      profile = getToolLayerProfile(adapter.name);
    }

    try {
      const [assets, distribution] = await Promise.all([
        loadCachedAssemblyAssets(deps.loadAssets, deps.now),
        toolId === 'vault'
          ? Promise.resolve<DistributionIndexResponse | null>(null)
          : deps.getDistributionIndex(),
      ]);
      return c.json(
        buildAssemblyView({
          tool,
          assets,
          profile,
          ...(distribution === null ? {} : { distributions: distribution.index }),
        }),
      );
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 500);
    }
  });

  return routes;
}

export const assemblyRoutes = assemblyRoutesFactory({
  loadAssets: loadAssemblyAssets,
  getDistributionIndex: () => getDistributionIndex({}, loadDistributionDeps),
  listAdapters: () => hubContext.getAllAdapters(),
});
