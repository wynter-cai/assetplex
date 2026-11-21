import { describe, expect, it } from 'vitest';
import { deriveHealth, describeHealth, nextAction, outdatedToolsText } from './identity-status';
import type { LastDiagnosis } from './identity-status';

const last = (overall: LastDiagnosis['overall'], modified = '2026-11-21T10:00:00.000Z'): LastDiagnosis => ({
  generatedAt: '2026-11-21T10:01:00.000Z',
  overall,
  suggestionCount: 2,
  docLastModifiedAt: modified,
});

describe('deriveHealth', () => {
  it('没有诊断记录时为未诊断', () => {
    expect(deriveHealth(null, '2026-11-21T10:00:00.000Z')).toBe('unknown');
  });

  it('正文在上次诊断后变更时判为待复检', () => {
    expect(deriveHealth(last('healthy'), '2026-11-21T11:00:00.000Z')).toBe('stale');
  });

  it('正文未变时沿用上次结论', () => {
    expect(deriveHealth(last('needs-attention'), '2026-11-21T10:00:00.000Z')).toBe(
      'needs-attention',
    );
  });
});

describe('nextAction', () => {
  it('未诊断时主按钮为 AI 深度诊断', () => {
    expect(nextAction({ health: 'unknown', pending: 3 })).toEqual({
      kind: 'diagnose',
      label: 'AI 深度诊断',
      primary: true,
    });
  });

  it('健康且全部最新时降级为重新诊断', () => {
    expect(nextAction({ health: 'healthy', pending: 0 })).toEqual({
      kind: 'diagnose',
      label: '重新诊断',
      primary: false,
    });
  });

  it('健康但有落后工具时主按钮为分发', () => {
    expect(nextAction({ health: 'healthy', pending: 2 })).toEqual({
      kind: 'distribute',
      label: '分发到 2 个工具',
      primary: true,
    });
  });
});

describe('describeHealth', () => {
  it('未诊断不显示假状态', () => {
    expect(describeHealth('unknown', 0).label).toBe('未诊断');
  });

  it('需关注显示建议数', () => {
    expect(describeHealth('needs-attention', 2).note).toContain('2 个建议');
  });
});

describe('outdatedToolsText', () => {
  it('列出仍是旧版的工具', () => {
    expect(
      outdatedToolsText([
        { toolName: 'TRAE', outdated: true },
        { toolName: 'Claude Code', outdated: false },
        { toolName: 'Codex', outdated: true },
      ]),
    ).toBe('TRAE、Codex 还是旧版');
  });

  it('全部最新时给出确定结论', () => {
    expect(outdatedToolsText([{ toolName: 'TRAE', outdated: false }])).toBe(
      '全部工具都是当前版本',
    );
  });
});
