/**
 * 身份工作台的本地偏好与上次诊断摘要（D40）
 *
 * 只存配置与摘要，不存正文；localStorage 不可用或内容损坏时静默降级为 null。
 */

import type { DiagnosisConfig } from '@/types/api';
import type { LastDiagnosis } from './identity-status';

const PREFS_KEY = 'assetplex.identity.diagnosis.v1';
const LAST_DIAGNOSIS_KEY = 'assetplex.identity.last-diagnosis.v1';

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 隐私模式 / 配额不足：偏好不落盘不阻断诊断
  }
}

function isConfig(value: unknown): value is DiagnosisConfig {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v['enabledRuleIds']) &&
    v['enabledRuleIds'].every((id) => typeof id === 'string') &&
    typeof v['preference'] === 'string' &&
    typeof v['presetId'] === 'string' &&
    typeof v['charBudget'] === 'number'
  );
}

/** 读取上次诊断偏好；没有或损坏返回 null（调用方回退后端默认） */
export function loadDiagnosisPrefs(): DiagnosisConfig | null {
  const value = readJson<unknown>(PREFS_KEY);
  return isConfig(value) ? value : null;
}

export function saveDiagnosisPrefs(config: DiagnosisConfig): void {
  writeJson(PREFS_KEY, config);
}

function isLastDiagnosis(value: unknown): value is LastDiagnosis {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['generatedAt'] === 'string' &&
    (v['overall'] === 'healthy' ||
      v['overall'] === 'needs-attention' ||
      v['overall'] === 'at-risk') &&
    typeof v['suggestionCount'] === 'number' &&
    typeof v['docLastModifiedAt'] === 'string'
  );
}

export function loadLastDiagnosis(): LastDiagnosis | null {
  const value = readJson<unknown>(LAST_DIAGNOSIS_KEY);
  return isLastDiagnosis(value) ? value : null;
}

export function saveLastDiagnosis(value: LastDiagnosis): void {
  writeJson(LAST_DIAGNOSIS_KEY, value);
}
