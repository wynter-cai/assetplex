import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DiagnosisSetup } from './DiagnosisSetup';
import type { DiagnosisConfig, DiagnosisConfigDefaults } from '@/types/api';

const defaults: DiagnosisConfigDefaults = {
  rules: [
    { id: 'ID-01', severity: 'high', mode: 'llm', form: 'user-profile', category: 'identity', signal: '角色是否具体', recommendation: '补具体职能', origin: 'builtin', overridesBuiltin: false, lockable: true },
    { id: 'ID-07', severity: 'low', mode: 'static', form: 'universal', category: 'identity', signal: '是否有输出示例', recommendation: '补示例', origin: 'builtin', overridesBuiltin: false, lockable: true },
    { id: 'SEC-01', severity: 'high', mode: 'static', form: 'universal', category: 'security', signal: '密钥与凭证', recommendation: '删除凭证', origin: 'builtin', overridesBuiltin: false, lockable: false },
  ],
  presets: [
    { id: 'default', label: '默认（推荐）', preference: '默认偏好' },
    { id: 'strict', label: '严格', preference: '严格偏好' },
    { id: 'light', label: '轻量', preference: '轻量偏好' },
  ],
  config: { enabledRuleIds: ['ID-01', 'ID-07', 'SEC-01'], preference: '默认偏好', presetId: 'default', charBudget: 6000 },
  counts: { builtin: 3, user: 0, llm: 1, static: 2, locked: 1 },
};

function renderSetup(config: DiagnosisConfig, onChange = vi.fn()): ReturnType<typeof render> {
  return render(
    <DiagnosisSetup
      doc={{ hubPath: 'identity/profile.md', currentVersion: 4, lines: 25, chars: 1050 }}
      defaults={defaults}
      config={config}
      onChange={onChange}
      expandRulesToken={0}
      focusPrefToken={0}
    />,
  );
}

describe('DiagnosisSetup（T11）', () => {
  it('规则计数实时，关闭一条后减少', () => {
    const onChange = vi.fn();
    renderSetup(defaults.config, onChange);
    expect(screen.getByText('3 条生效')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('ID-07 是否有输出示例'));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ enabledRuleIds: ['ID-01', 'SEC-01'] }),
    );
  });

  it('安全规则锁定，不可关闭', () => {
    renderSetup(defaults.config);
    expect(screen.getByLabelText('SEC-01 密钥与凭证')).toBeDisabled();
    expect(screen.getByText('锁定')).toBeInTheDocument();
  });

  it('点预设替换偏好，手改后标记为 custom', () => {
    const onChange = vi.fn();
    renderSetup(defaults.config, onChange);
    fireEvent.click(screen.getByRole('button', { name: '严格' }));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ presetId: 'strict', preference: '严格偏好' }),
    );
    fireEvent.change(screen.getByLabelText('诊断偏好'), { target: { value: '只关注边界' } });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ presetId: 'custom', preference: '只关注边界' }),
    );
  });

  it('偏好显示 600 上限', () => {
    renderSetup({ ...defaults.config, preference: '字' });
    expect(screen.getByText('1 / 600')).toBeInTheDocument();
  });
});
