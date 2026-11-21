import { beforeEach, describe, expect, it } from 'vitest';
import { loadDiagnosisPrefs, loadLastDiagnosis, saveDiagnosisPrefs, saveLastDiagnosis } from './identity-prefs';
import type { DiagnosisConfig } from '@/types/api';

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
