import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { TraeCnAdapter } from '../../../src/core/adapters/trae-cn.js';
import type { AssemblyAsset } from '../../../src/core/assembly-view.js';
import type { DistributionIndexResponse } from '../../../src/core/distribution-index.js';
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
