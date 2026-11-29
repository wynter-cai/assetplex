import { beforeEach, describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { TraeCnAdapter } from '../../../src/core/adapters/trae-cn.js';
import type { AssemblyAsset } from '../../../src/core/assembly-view.js';
import {
  invalidateDistributionIndex,
  type DistributionIndexResponse,
} from '../../../src/core/distribution-index.js';
import { assemblyRoutesFactory } from '../../../src/server/routes/assembly.js';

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

function harness(assets: AssemblyAsset[], index: DistributionIndexResponse['index'] = {}) {
  const app = new Hono();
  app.route(
    '/api/assembly',
    assemblyRoutesFactory({
      loadAssets: async () => assets,
      getDistributionIndex: async () => distribution(index),
      listAdapters: () => [new TraeCnAdapter()],
    }),
  );
  return app;
}

/** loadAssets 同时代表 getAsset 正文读取与 readHubFile 资源读取。 */
function countingHarness() {
  let now = 1_000;
  let assetReads = 0;
  let distributionReads = 0;
  const app = new Hono();
  app.route(
    '/api/assembly',
    assemblyRoutesFactory({
      loadAssets: async () => {
        assetReads += 1;
        return ASSETS;
      },
      getDistributionIndex: async () => {
        distributionReads += 1;
        return distribution({});
      },
      listAdapters: () => [new TraeCnAdapter()],
      now: () => now,
    }),
  );
  return {
    app,
    assetReads: () => assetReads,
    distributionReads: () => distributionReads,
    advance: (milliseconds: number) => { now += milliseconds; },
  };
}

const ASSETS: AssemblyAsset[] = [
  { id: 'identity/profile.md', name: 'profile', category: 'identity', path: 'identity/profile.md', content: '身份' },
  { id: 'memory/notes.md', name: 'notes', category: 'memory', path: 'memory/notes.md', content: '记忆' },
  {
    id: 'skills/demo/SKILL.md',
    name: 'demo',
    category: 'skill',
    path: 'skills/demo/SKILL.md',
    description: '技能',
    content: '---\nname: demo\ndescription: 技能\n---\n正文\n',
  },
  {
    id: 'mcp/mcp.sources.json',
    name: 'mcp',
    category: 'mcp',
    path: 'mcp/mcp.sources.json',
    content: JSON.stringify({ mcpServers: { search: { description: '搜索' } } }),
  },
];

describe('GET /api/assembly', () => {
  beforeEach(() => {
    invalidateDistributionIndex();
  });

  it('30 秒内第二次请求命中缓存，不重复读取资产正文与深度资源', async () => {
    const harness = countingHarness();
    const first = await (await harness.app.request('/api/assembly')).json();
    const second = await (await harness.app.request('/api/assembly')).json();

    expect(second).toEqual(first);
    expect(harness.assetReads()).toBe(1);
    expect(harness.distributionReads()).toBe(0);
  });

  it('缓存满 30 秒后重新读取资产与资源', async () => {
    const harness = countingHarness();
    await harness.app.request('/api/assembly');
    harness.advance(29_999);
    await harness.app.request('/api/assembly');
    expect(harness.assetReads()).toBe(1);

    harness.advance(1);
    await harness.app.request('/api/assembly');
    expect(harness.assetReads()).toBe(2);
  });

  it('复用 invalidateDistributionIndex 后，写入成功可立即刷新装配数据', async () => {
    const harness = countingHarness();
    await harness.app.request('/api/assembly');
    invalidateDistributionIndex();
    await harness.app.request('/api/assembly');

    expect(harness.assetReads()).toBe(2);
  });

  it('并发请求共用同一次资产加载，工具视图也复用资产缓存', async () => {
    const harness = countingHarness();
    const responses = await Promise.all([
      harness.app.request('/api/assembly?tool=trae-cn'),
      harness.app.request('/api/assembly'),
    ]);

    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(harness.assetReads()).toBe(1);
    expect(harness.distributionReads()).toBe(1);
  });

  it('加载失败不写入缓存，下一次请求可重试', async () => {
    let attempts = 0;
    const app = new Hono();
    app.route(
      '/api/assembly',
      assemblyRoutesFactory({
        loadAssets: async () => {
          attempts += 1;
          if (attempts === 1) throw new Error('读取失败');
          return ASSETS;
        },
        getDistributionIndex: async () => distribution({}),
        listAdapters: () => [new TraeCnAdapter()],
      }),
    );

    expect((await app.request('/api/assembly')).status).toBe(500);
    expect((await app.request('/api/assembly')).status).toBe(200);
    expect(attempts).toBe(2);
  });

  it('tool 省略时返回资产箱六层视图，JSON 形状符合契约', async () => {
    const res = await harness(ASSETS).request('/api/assembly');

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.tool).toEqual({ id: 'vault', name: '我的资产箱' });
    expect(body.layers).toHaveLength(6);
    expect(body.layers.map((layer: { key: string }) => layer.key)).toEqual([
      'identity',
      'memory',
      'catalog',
      'tools',
      'body',
      'deep',
    ]);
    expect(body.layers[0]).toMatchObject({ support: 'supported', count: 1, tokens: 2 });
    expect(body.totalAlwaysTokens).toBe(11);
    expect(body.incompleteLayers).toEqual([]);
  });

  it('tool=vault 与省略 tool 等价', async () => {
    const app = harness(ASSETS);
    const omitted = await (await app.request('/api/assembly')).json();
    const explicit = await (await app.request('/api/assembly?tool=vault')).json();
    expect(explicit).toEqual(omitted);
  });

  it('工具视图只返回已同步条目，unknown 层不用资产箱数据补齐', async () => {
    const app = harness(ASSETS, {
      'identity/profile.md': [
        { toolId: 'trae-cn', toolName: 'TRAE 中国版', status: 'synced', targetPath: '/demo/memory/user_profile.md' },
      ],
      'memory/notes.md': [
        { toolId: 'trae-cn', toolName: 'TRAE 中国版', status: 'pending', targetPath: '/demo/memory/notes.md' },
      ],
    });
    const res = await app.request('/api/assembly?tool=trae-cn');

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.tool).toEqual({ id: 'trae-cn', name: 'TRAE 中国版' });
    expect(body.layers[0].items).toEqual([
      {
        id: 'identity/profile.md',
        name: 'profile',
        category: 'identity',
        path: '/demo/memory/user_profile.md',
        tokens: 2,
      },
    ]);
    expect(body.layers[1]).toMatchObject({ support: 'supported', count: 0, tokens: 0, items: [] });
    expect(body.totalAlwaysTokens).toBe(2);
  });

  it('未知工具 id 返回可读 404，不 500', async () => {
    const res = await harness(ASSETS).request('/api/assembly?tool=missing-tool');

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toContain('未知工具');
    expect(body.error).toContain('missing-tool');
  });

  it('未声明画像的未来工具全部为 unknown，且常驻合计不计入', async () => {
    const app = new Hono();
    app.route(
      '/api/assembly',
      assemblyRoutesFactory({
        loadAssets: async () => ASSETS,
        getDistributionIndex: async () => distribution({}),
        listAdapters: () => [
          {
            name: 'future-tool',
            displayName: 'Future Tool',
          } as unknown as TraeCnAdapter,
        ],
      }),
    );
    const res = await app.request('/api/assembly?tool=future-tool');

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.layers.every((layer: { support: string }) => layer.support === 'unknown')).toBe(true);
    expect(body.layers.every((layer: { count: number; tokens: number | null; items: unknown[] }) =>
      layer.count === 0 && layer.tokens === null && layer.items.length === 0,
    )).toBe(true);
    expect(body.totalAlwaysTokens).toBe(0);
    expect(body.incompleteLayers).toEqual(['identity', 'memory', 'catalog', 'tools']);
  });
});
