import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { IdentityHeader } from './IdentityHeader';

const base = {
  name: '身份档案',
  hubPath: 'identity/profile.md',
  currentVersion: 4,
  lastModifiedAt: '2026-11-21T10:00:00.000Z',
  health: { label: '需关注', tone: 'warn' as const, note: '2 个建议待处理' },
  onNext: vi.fn(),
  onEdit: vi.fn(),
  onHistory: vi.fn(),
  onDiagnose: vi.fn(),
  onDistribute: vi.fn(),
};

describe('IdentityHeader（T17 单一动作入口）', () => {
  it('未健康时主按钮为 AI 深度诊断，菜单不重复该动作', () => {
    render(
      <IdentityHeader
        {...base}
        action={{ kind: 'diagnose', label: 'AI 深度诊断', primary: true }}
      />,
    );
    expect(screen.getByTestId('identity-primary-action')).toHaveTextContent('AI 深度诊断');
    fireEvent.click(screen.getByRole('button', { name: /更多/ }));
    expect(screen.getByRole('menuitem', { name: '编辑正文' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: '历史版本' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: '重新诊断' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: '管理分发' })).toBeInTheDocument();
  });

  it('主按钮为分发时，菜单提供重新诊断而不重复管理分发', () => {
    render(
      <IdentityHeader
        {...base}
        action={{ kind: 'distribute', label: '分发到 2 个工具', primary: true }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /更多/ }));
    expect(screen.getByRole('menuitem', { name: '重新诊断' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: '管理分发' })).not.toBeInTheDocument();
  });

  it('健康态只展示状态，不出现旧版操作链接', () => {
    render(
      <IdentityHeader
        {...base}
        health={{ label: '健康', tone: 'ok', note: '没有需要处理的问题' }}
        action={{ kind: 'diagnose', label: '重新诊断', primary: false }}
      />,
    );
    expect(screen.getByText('健康')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '查看历史' })).not.toBeInTheDocument();
  });
});
