import { describe, expect, it } from 'vitest';
import {
  buildAssemblyView,
  type AssemblyAsset,
  type BuildAssemblyViewInput,
} from '../../../src/core/assembly-view.js';
import type { ToolLayerProfile } from '../../../src/core/assembly-profile.js';

const SUPPORTED: ToolLayerProfile = {
  identity: { support: 'supported' },
  memory: { support: 'supported' },
  catalog: { support: 'supported' },
  tools: { support: 'supported' },
  body: { support: 'supported' },
  deep: { support: 'supported' },
};

function asset(overrides: Partial<AssemblyAsset> & Pick<AssemblyAsset, 'id' | 'name' | 'category'>): AssemblyAsset {
  return { path: overrides.id, content: '', ...overrides };
}

function build(assets: AssemblyAsset[], overrides: Partial<BuildAssemblyViewInput> = {}) {
  return buildAssemblyView({
    tool: { id: 'vault', name: '我的资产箱' },
    assets,
    profile: SUPPORTED,
    ...overrides,
  });
}

describe('buildAssemblyView — C1 六层固定顺序', () => {
  it('空库也按身份、记忆、能力目录、工具目录、按需正文、深度资源返回', () => {
    const view = build([]);

    expect(view.layers.map((layer) => layer.key)).toEqual([
      'identity',
      'memory',
      'catalog',
      'tools',
      'body',
      'deep',
    ]);
    expect(view.layers.map((layer) => layer.label)).toEqual([
      '身份',
      '记忆',
      '能力目录',
      '工具目录',
      '按需正文',
      '深度资源',
    ]);
    expect(view.layers.map((layer) => layer.mode)).toEqual([
      'always',
      'always',
      'always',
      'always',
      'on-demand',
      'on-demand',
    ]);
    expect(view.layers.every((layer) => layer.support === 'supported')).toBe(true);
    expect(view.layers.every((layer) => layer.tokens === 0 && layer.count === 0)).toBe(true);
    expect(view.totalAlwaysTokens).toBe(0);
    expect(view.incompleteLayers).toEqual([]);
  });
});

describe('buildAssemblyView — C2 常驻预算', () => {
  it('前四层按各自估算对象求和，按需层不进入合计', () => {
    const view = build([
      asset({ id: 'identity/profile.md', name: 'profile', category: 'identity', content: '身份' }),
      asset({ id: 'memory/notes.md', name: 'notes', category: 'memory', content: '记忆' }),
      asset({
        id: 'skills/demo/SKILL.md',
        name: 'demo',
        category: 'skill',
        description: '技能',
        content: '---\nname: demo\ndescription: 技能\n---\n正文\n',
      }),
      asset({
        id: 'mcp/mcp.sources.json',
        name: 'mcp',
        category: 'mcp',
        content: JSON.stringify({ mcpServers: { search: { description: '搜索' } } }),
      }),
      asset({ id: 'rules/demo.md', name: 'demo-rule', category: 'rule', content: '规则' }),
    ]);

    expect(view.layers[0]?.tokens).toBe(2);
    expect(view.layers[1]?.tokens).toBe(2);
    expect(view.layers[2]?.tokens).toBe(3);
    expect(view.layers[3]?.tokens).toBe(4);
    expect(view.layers[4]?.tokens).toBe(4);
    expect(view.totalAlwaysTokens).toBe(11);
    expect(view.incompleteLayers).toEqual([]);
  });

  it('无法估算的常驻层返回 null 并进入 incompleteLayers，不按 0 处理', () => {
    const view = build([
      asset({ id: 'identity/profile.md', name: 'profile', category: 'identity', content: null }),
      asset({
        id: 'memory/cloud.md',
        name: 'cloud',
        category: 'memory',
        memoryKind: 'cloud',
        content: null,
      }),
      asset({ id: 'skills/demo/SKILL.md', name: 'demo', category: 'skill', description: '技能' }),
      asset({ id: 'mcp/broken.json', name: 'broken', category: 'mcp', content: '{broken' }),
    ]);

    expect(view.layers[0]?.tokens).toBeNull();
    expect(view.layers[1]?.tokens).toBeNull();
    expect(view.layers[3]?.tokens).toBeNull();
    expect(view.totalAlwaysTokens).toBe(3);
    expect(view.incompleteLayers).toEqual(['identity', 'memory', 'tools']);
  });

  it('文件型记忆与云端记忆同层时，云端来源不计入 token 且给出原因', () => {
    const view = build([
      asset({ id: 'memory/local.md', name: 'local', category: 'memory', content: '本地' }),
      asset({ id: 'memory/cloud.md', name: 'cloud', category: 'memory', memoryKind: 'cloud' }),
    ]);

    expect(view.layers[1]?.count).toBe(2);
    expect(view.layers[1]?.tokens).toBeNull();
    expect(view.layers[1]?.reason).toContain('云端记忆');
    expect(view.layers[1]?.items.find((item) => item.id === 'memory/cloud.md')?.tokens).toBeNull();
  });
});

describe('buildAssemblyView — 按需正文与深度资源', () => {
  it('正文层只统计技能正文和规则正文，深度层统计 references/scripts/assets 资源', () => {
    const view = build([
      asset({
        id: 'skills/demo/SKILL.md',
        name: 'demo',
        category: 'skill',
        description: '技能',
        content: '---\nname: demo\ndescription: 技能\n---\n技能正文\n',
        resources: [
          { id: 'skills/demo/SKILL.md/references/guide.md', name: 'guide.md', content: '参考' },
          { id: 'skills/demo/SKILL.md/scripts/run.js', name: 'run.js', content: null },
        ],
      }),
      asset({ id: 'rules/demo.md', name: 'demo-rule', category: 'rule', content: '规则正文' }),
    ]);

    expect(view.layers[4]?.items.map((item) => item.id)).toEqual([
      'skills/demo/SKILL.md',
      'rules/demo.md',
    ]);
    expect(view.layers[4]?.tokens).toBe(8);
    expect(view.layers[5]?.count).toBe(2);
    expect(view.layers[5]?.tokens).toBeNull();
    expect(view.layers[5]?.items[1]?.tokens).toBeNull();
  });
});

describe('buildAssemblyView — C3/C7 工具数据诚实', () => {
  it('unknown 与 unsupported 层不用资产箱数据补齐', () => {
    const profile: ToolLayerProfile = {
      ...SUPPORTED,
      identity: { support: 'unknown', reason: '该工具未提供此层信息' },
      memory: { support: 'unsupported', reason: '云端记忆，本机不可读取' },
    };
    const view = build(
      [
        asset({ id: 'identity/profile.md', name: 'profile', category: 'identity', content: '身份' }),
        asset({ id: 'memory/notes.md', name: 'notes', category: 'memory', content: '记忆' }),
      ],
      { tool: { id: 'demo-tool', name: 'Demo Tool' }, profile },
    );

    expect(view.layers[0]).toMatchObject({
      support: 'unknown',
      reason: '该工具未提供此层信息',
      count: 0,
      tokens: null,
      items: [],
    });
    expect(view.layers[1]).toMatchObject({
      support: 'unsupported',
      reason: '云端记忆，本机不可读取',
      count: 0,
      tokens: null,
      items: [],
    });
    expect(view.totalAlwaysTokens).toBe(0);
    expect(view.incompleteLayers).toEqual(['identity', 'memory']);
  });

  it('工具视图只返回该工具已同步条目，并使用目标路径', () => {
    const view = build(
      [
        asset({ id: 'identity/profile.md', name: 'profile', category: 'identity', content: '身份' }),
        asset({ id: 'identity/other.md', name: 'other', category: 'identity', content: '其他' }),
      ],
      {
        tool: { id: 'trae-cn', name: 'TRAE 中国版' },
        distributions: {
          'identity/profile.md': [
            { toolId: 'trae-cn', status: 'synced', targetPath: '/demo/memory/user_profile.md' },
          ],
          'identity/other.md': [{ toolId: 'trae-cn', status: 'pending', targetPath: '/demo/other.md' }],
        },
      },
    );

    expect(view.layers[0]?.items).toEqual([
      {
        id: 'identity/profile.md',
        name: 'profile',
        category: 'identity',
        path: '/demo/memory/user_profile.md',
        tokens: 2,
      },
    ]);
  });
  it.each([
    { kind: '文件型', targetPath: '/tool/skills/demo/SKILL.md', base: '/tool/skills/demo' },
    { kind: '目录型', targetPath: '/tool/skills/demo', base: '/tool/skills/demo' },
  ])('工具视图的深度资源以$kind技能目标路径为基准，不暴露资产箱路径', ({ targetPath, base }) => {
    const view = build(
      [
        asset({
          id: 'skills/demo/SKILL.md',
          name: 'demo',
          category: 'skill',
          description: '技能',
          content: '正文',
          resources: [
            {
              id: 'skills/demo/SKILL.md/references/guide.md',
              name: 'guide.md',
              path: '/hub/skills/demo/references/guide.md',
              content: '参考',
            },
            {
              id: 'skills/demo/scripts/run.js',
              name: 'run.js',
              path: '/hub/skills/demo/scripts/run.js',
              content: null,
            },
          ],
        }),
      ],
      {
        tool: { id: 'trae-cn', name: 'TRAE 中国版' },
        distributions: {
          'skills/demo/SKILL.md': [
            { toolId: 'trae-cn', status: 'synced', targetPath },
          ],
        },
      },
    );

    expect(view.layers[5]?.items.map((item) => item.path)).toEqual([
      `${base}/references/guide.md`,
      `${base}/scripts/run.js`,
    ]);
  });
});

describe('buildAssemblyView — 1000 资产性能预算', () => {
  it('纯函数聚合 1000 个资产不触发扫描，P95 小于 500ms', () => {
    const assets = Array.from({ length: 1000 }, (_, index) =>
      asset({
        id: `skills/demo-${index}/SKILL.md`,
        name: `demo-${index}`,
        category: 'skill',
        description: '演示技能',
        content: `---\nname: demo-${index}\ndescription: 演示技能\n---\n正文\n`,
      }),
    );
    const durations: number[] = [];
    for (let run = 0; run < 25; run += 1) {
      const start = performance.now();
      const view = build(assets);
      durations.push(performance.now() - start);
      expect(view.layers[2]?.count).toBe(1000);
    }
    durations.sort((a, b) => a - b);
    const p95 = durations[Math.ceil(durations.length * 0.95) - 1] ?? Number.POSITIVE_INFINITY;
    expect(p95).toBeLessThan(500);
  });
});
