import { beforeEach, describe, expect, it } from 'vitest';
import { loadDiagnosisPrefs, loadLastDiagnosis, mergeDiagnosisConfig, saveDiagnosisPrefs, saveLastDiagnosis } from './identity-prefs';
import type { DiagnosisConfig, DiagnosisConfigDefaults } from '@/types/api';

const config: DiagnosisConfig = {
  enabledRuleIds: ['ID-01', 'ID-03'],
  preference: '优先关注边界',
  presetId: 'custom',
  charBudget: 12000,
};

describe('identity-prefs', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('偏好写入后可原样读回', () => {
    saveDiagnosisPrefs(config);
    expect(loadDiagnosisPrefs()).toEqual(config);
  });

  it('损坏的偏好降级为 null，不抛错', () => {
    window.localStorage.setItem('assetplex.identity.diagnosis.v1', '{not-json');
    expect(loadDiagnosisPrefs()).toBeNull();
  });

  it('结构不符的偏好视为无效', () => {
    window.localStorage.setItem(
      'assetplex.identity.diagnosis.v1',
      JSON.stringify({ enabledRuleIds: 'oops' }),
    );
    expect(loadDiagnosisPrefs()).toBeNull();
  });

  it('上次诊断摘要可读写', () => {
    const last = {
      generatedAt: '2026-11-21T10:01:00.000Z',
      overall: 'needs-attention' as const,
      suggestionCount: 2,
      docLastModifiedAt: '2026-11-21T10:00:00.000Z',
    };
    saveLastDiagnosis(last);
    expect(loadLastDiagnosis()).toEqual(last);
  });
});

describe('mergeDiagnosisConfig', () => {
  const defaults: DiagnosisConfigDefaults = {
    rules: [
      { id: 'ID-01', severity: 'high', mode: 'llm', form: 'user-profile', category: 'identity', signal: 's', recommendation: 'r', origin: 'builtin', overridesBuiltin: false, lockable: true },
      { id: 'SEC-01', severity: 'high', mode: 'static', form: 'universal', category: 'security', signal: 's', recommendation: 'r', origin: 'builtin', overridesBuiltin: false, lockable: false },
    ],
    presets: [],
    config: { enabledRuleIds: ['ID-01', 'SEC-01'], preference: '', presetId: 'default', charBudget: 6000 },
    counts: { builtin: 2, user: 0, llm: 1, static: 1, locked: 1 },
  };

  it('丢弃规则集里已不存在的 ruleId', () => {
    const merged = mergeDiagnosisConfig(defaults, {
      enabledRuleIds: ['ID-01', 'ID-99'],
      preference: '保留我',
      presetId: 'custom',
      charBudget: 6000,
    });
    expect(merged.enabledRuleIds).toEqual(['ID-01']);
    expect(merged.preference).toBe('保留我');
  });

  it('保存的规则全部失效时回退默认配置', () => {
    const merged = mergeDiagnosisConfig(defaults, {
      enabledRuleIds: ['ID-99'],
      preference: '',
      presetId: 'custom',
      charBudget: 6000,
    });
    expect(merged.enabledRuleIds).toEqual(['ID-01', 'SEC-01']);
  });
});
