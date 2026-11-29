import { describe, expect, it } from 'vitest';
import {
  BUILTIN_TOOL_LAYER_PROFILES,
  getToolLayerProfile,
  type ToolLayerProfile,
} from '../../../src/core/assembly-profile.js';
import { buildAssemblyView } from '../../../src/core/assembly-view.js';

const BUILTIN_TOOL_IDS = ['trae-cn', 'claude-code', 'codex', 'workbuddy', 'qoder'] as const;

describe('工具装载画像 — 当前 5 个内置适配器', () => {
  it('只声明现有 5 个内置适配器，不虚构第 6 个', () => {
    expect(Object.keys(BUILTIN_TOOL_LAYER_PROFILES).sort()).toEqual([...BUILTIN_TOOL_IDS].sort());
  });

  it.each(BUILTIN_TOOL_IDS)('%s 的已声明层有明确三态，未声明层为 unknown 且原因可读', (toolId) => {
    const profile = getToolLayerProfile(toolId);
    expect(Object.keys(profile)).toEqual(['identity', 'memory', 'catalog', 'tools', 'body', 'deep']);
    for (const layer of Object.values(profile)) {
      expect(['supported', 'unsupported', 'unknown']).toContain(layer.support);
      if (layer.support !== 'supported') {
        expect(layer.reason).toBeTruthy();
        expect(layer.reason?.length).toBeGreaterThan(0);
      }
    }
  });

  it('TRAE CN：文件记忆与技能目录有明确机制', () => {
    const profile = getToolLayerProfile('trae-cn');
    expect(profile.identity.support).toBe('supported');
    expect(profile.memory.support).toBe('supported');
    expect(profile.catalog.support).toBe('supported');
    expect(profile.tools.support).toBe('supported');
    expect(profile.body.support).toBe('supported');
    expect(profile.deep.support).toBe('supported');
  });

  it('Claude Code：未实现本地记忆来源，记忆层保持 unknown', () => {
    const profile = getToolLayerProfile('claude-code');
    expect(profile.identity.support).toBe('supported');
    expect(profile.catalog.support).toBe('supported');
    expect(profile.tools.support).toBe('supported');
    expect(profile.body.support).toBe('supported');
    expect(profile.deep.support).toBe('supported');
    expect(profile.memory).toEqual({ support: 'unknown', reason: '该工具未提供此层信息' });
  });

  it('Codex：未实现本地记忆来源，记忆层保持 unknown', () => {
    const profile = getToolLayerProfile('codex');
    expect(profile.identity.support).toBe('supported');
    expect(profile.catalog.support).toBe('supported');
    expect(profile.tools.support).toBe('supported');
    expect(profile.body.support).toBe('supported');
    expect(profile.deep.support).toBe('supported');
    expect(profile.memory).toEqual({ support: 'unknown', reason: '该工具未提供此层信息' });
  });

  it('WorkBuddy：身份、文件记忆、技能、规则与 MCP 均有显式映射', () => {
    const profile = getToolLayerProfile('workbuddy');
    expect(Object.values(profile).every((layer) => layer.support === 'supported')).toBe(true);
  });

  it('Qoder：项目级身份/技能/规则有机制，MCP 与记忆未声明', () => {
    const profile = getToolLayerProfile('qoder');
    expect(profile.identity.support).toBe('supported');
    expect(profile.catalog.support).toBe('supported');
    expect(profile.body.support).toBe('supported');
    expect(profile.deep.support).toBe('supported');
    expect(profile.tools).toEqual({ support: 'unknown', reason: '该工具未提供此层信息' });
    expect(profile.memory).toEqual({ support: 'unknown', reason: '该工具未提供此层信息' });
  });

  it('未来适配器未声明时全部落 unknown', () => {
    const profile = getToolLayerProfile('future-tool');
    expect(Object.values(profile).every((layer) => layer.support === 'unknown')).toBe(true);
    expect(Object.values(profile).every((layer) => layer.reason === '该工具未提供此层信息')).toBe(true);
  });
});

describe('工具装载画像 — 不用资产箱数据反推支持', () => {
  it('资产箱存在身份与记忆，不会把工具的 unknown 层变成 supported', () => {
    const profile = getToolLayerProfile('future-tool');
    const view = buildAssemblyView({
      tool: { id: 'future-tool', name: 'Future Tool' },
      profile,
      assets: [
        { id: 'identity/profile.md', name: 'profile', category: 'identity', content: '身份' },
        { id: 'memory/notes.md', name: 'notes', category: 'memory', content: '记忆' },
      ],
    });

    expect(view.layers[0]?.support).toBe('unknown');
    expect(view.layers[1]?.support).toBe('unknown');
    expect(view.layers[0]?.items).toEqual([]);
    expect(view.layers[1]?.items).toEqual([]);
  });

  it('云端记忆可声明为 unsupported + reason，且不产生伪造条目', () => {
    const profile: ToolLayerProfile = {
      ...getToolLayerProfile('future-tool'),
      memory: { support: 'unsupported', reason: '云端记忆，本机不可读取' },
    };
    const view = buildAssemblyView({
      tool: { id: 'future-tool', name: 'Future Tool' },
      profile,
      assets: [{ id: 'memory/cloud.md', name: 'cloud', category: 'memory', memoryKind: 'cloud' }],
    });

    expect(view.layers[1]).toMatchObject({
      support: 'unsupported',
      reason: '云端记忆，本机不可读取',
      count: 0,
      tokens: null,
      items: [],
    });
  });
});
