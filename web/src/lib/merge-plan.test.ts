import { describe, it, expect } from 'vitest';
import { mergePlanFor, mergeKindLabel } from './merge-plan';

describe('mergePlanFor 合并入口分流（spec 02 Scenario 4.2）', () => {
  it('结构化配置交给规则引擎，避免改坏格式', () => {
    expect(mergePlanFor('rule', 'rules/settings.json')).toBe('rule');
    expect(mergePlanFor('rule', 'rules/pyproject.toml')).toBe('rule');
    expect(mergePlanFor('rule', 'rules/pipeline.yaml')).toBe('rule');
    expect(mergePlanFor('rule', 'rules/pipeline.YML')).toBe('rule');
  });

  it('文本 / Markdown 交给模型起草', () => {
    expect(mergePlanFor('identity', 'identity/profile.md')).toBe('ai');
    expect(mergePlanFor('skill', 'skills/demo/SKILL.md')).toBe('ai');
    expect(mergePlanFor('rule', 'rules/no-extension')).toBe('ai');
  });

  it('MCP 类别一律按结构合并（各工具形态不一，模型容易改格式）', () => {
    expect(mergePlanFor('mcp', 'mcp/mcp.md')).toBe('rule');
    expect(mergePlanFor('mcp', 'mcp/servers.json')).toBe('rule');
  });

  it('展示标注只有两档，不出现第三套说法', () => {
    expect(mergeKindLabel('ai')).toBe('AI 合并');
    expect(mergeKindLabel('rule')).toBe('程序合并');
  });
});
