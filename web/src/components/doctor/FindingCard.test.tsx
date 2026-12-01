/**
 * FindingCard 测试（redesign-asset-lifecycle T17，spec G3）
 *
 * 每条问题固定四段：证据（文件 + 行）/ 判定依据 / 建议 / 应用·忽略。
 * 忽略回调逐条回传；应用入口只给可修复且证据充分的问题。
 */

import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FindingCard } from './FindingCard';
import type { RuleFinding } from '@/types/api';

function finding(overrides: Partial<RuleFinding> = {}): RuleFinding {
  return {
    id: 'f1',
    ruleId: 'identity.no-behavior',
    severity: 'medium',
    confidence: 'high',
    source: 'llm',
    title: '人设缺少行为约束',
    finding: '只写了身份，没有写该怎么做事',
    impact: '换工具后风格不一致',
    suggestion: '补三条行为规则',
    evidence: [{ hubRelativePath: 'identity/profile.md', line: 12, snippet: '- 背景：示例架构师' }],
    insufficientEvidence: false,
    fixable: true,
    ignored: false,
    ...overrides,
  };
}

describe('FindingCard 四段结构（G3）', () => {
  it('固定渲染四段：证据（文件 + 行）/ 判定依据 / 建议 / 应用·忽略', () => {
    render(<FindingCard finding={finding()} onIgnore={() => undefined} onApply={() => undefined} />);
    expect(screen.getByText('证据（文件 + 行）')).toBeInTheDocument();
    expect(screen.getByText('判定依据')).toBeInTheDocument();
    expect(screen.getByText('建议')).toBeInTheDocument();
    expect(screen.getByText('应用 / 忽略')).toBeInTheDocument();
  });

  it('证据段：路径 + 行号 + 原文片段；判定依据段：规则编号 + 标题 + 判定说明', () => {
    render(<FindingCard finding={finding()} />);
    expect(screen.getByText('identity/profile.md:12')).toBeInTheDocument();
    expect(screen.getByText('- 背景：示例架构师')).toBeInTheDocument();
    expect(screen.getByText('identity.no-behavior · 人设缺少行为约束')).toBeInTheDocument();
    expect(screen.getByText('只写了身份，没有写该怎么做事')).toBeInTheDocument();
  });

  it('行号缺失（片段制证据）：标注片段序号，不冒充行号', () => {
    render(
      <FindingCard
        finding={finding({ evidence: [{ hubRelativePath: 'identity/profile.md', line: null, snippet: '片段', snippetIndex: 2 }] })}
      />,
    );
    expect(screen.getByText('identity/profile.md · 片段序号 2')).toBeInTheDocument();
  });

  it('建议段：展示修复建议与影响；不缺建议时只给固定文案', () => {
    render(<FindingCard finding={finding()} />);
    expect(screen.getByText('补三条行为规则')).toBeInTheDocument();
    expect(screen.getByText('影响：换工具后风格不一致')).toBeInTheDocument();
    render(<FindingCard finding={finding({ id: 'f2', suggestion: '' })} />);
    expect(screen.getAllByText('证据不足，无法确定')).toHaveLength(1);
  });

  it('可修复且证据充分：提供应用入口并回传该条；不可修复不提供应用', () => {
    const applied: string[] = [];
    const { unmount } = render(<FindingCard finding={finding()} onApply={(item) => applied.push(item.id)} />);
    fireEvent.click(screen.getByRole('button', { name: '应用修复' }));
    expect(applied).toEqual(['f1']);
    unmount();

    render(<FindingCard finding={finding({ fixable: false })} onApply={() => undefined} />);
    expect(screen.queryByRole('button', { name: '应用修复' })).not.toBeInTheDocument();
  });

  it('证据不足：固定文案，不冒充可修复、不提供应用入口', () => {
    render(
      <FindingCard
        finding={finding({ insufficientEvidence: true, evidence: [], fixable: true })}
        onApply={() => undefined}
      />,
    );
    expect(screen.getAllByText('证据不足，无法确定').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: '应用修复' })).not.toBeInTheDocument();
  });

  it('忽略入口：点击回传该条；未给回调不渲染按钮（批量报告只读）', () => {
    const ignored: string[] = [];
    const { unmount } = render(<FindingCard finding={finding()} onIgnore={(item) => ignored.push(item.id)} />);
    fireEvent.click(screen.getByRole('button', { name: '忽略' }));
    expect(ignored).toEqual(['f1']);
    unmount();

    render(<FindingCard finding={finding()} />);
    expect(screen.queryByRole('button', { name: '忽略' })).not.toBeInTheDocument();
  });
});
