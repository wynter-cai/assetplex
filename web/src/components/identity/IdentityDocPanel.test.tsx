import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { IdentityDocPanel } from './IdentityDocPanel';

const CONTENT = ['# 身份档案', '', '## 我是谁', '- 职能：架构师', '', '## 我不做什么', '- 不编造客户名'].join('\n');

describe('IdentityDocPanel（T10 阅读与编辑）', () => {
  it('渲染态按节展示，可折叠', () => {
    render(
      <IdentityDocPanel
        content={CONTENT}
        currentVersion={4}
        editing={false}
        dirty={false}
        saving={false}
        onStartEdit={vi.fn()}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByText('我是谁')).toBeInTheDocument();
    expect(screen.getByText('职能：架构师')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /我是谁/ }));
    expect(screen.queryByText('职能：架构师')).not.toBeInTheDocument();
  });

  it('编辑态展示未保存标记，取消前先确认', () => {
    const onCancel = vi.fn();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(
      <IdentityDocPanel
        content={CONTENT}
        currentVersion={4}
        editing
        dirty
        saving={false}
        onStartEdit={vi.fn()}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={onCancel}
      />,
    );
    expect(screen.getByText('未保存')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(confirmSpy).toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it('保存按钮在无改动时禁用', () => {
    render(
      <IdentityDocPanel
        content={CONTENT}
        currentVersion={4}
        editing
        dirty={false}
        saving={false}
        onStartEdit={vi.fn()}
        onChange={vi.fn()}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: '保存为新版本' })).toBeDisabled();
  });
});
