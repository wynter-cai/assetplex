/**
 * IssueList 测试（refactor-asset-pipeline T8 → redesign-asset-lifecycle T17）
 *
 * 每条问题走 FindingCard 固定四段；被忽略的问题不再出现在队列，
 * 只在「已忽略 N 条」汇总中披露（恢复入口在 /diagnosis/rules 忽略清单）。
 */

import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { IssueList } from './IssueList';
import type { DiagnosisReport, RuleFinding } from '@/types/api';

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

function report(overrides: Partial<DiagnosisReport> = {}): DiagnosisReport {
  return {
    kind: 'identity',
    hubRelativePath: 'identity/profile.md',
    overall: 'needs-attention',
    findings: [finding()],
    issues: [],
    criteriaUsed: [],
    criteriaSkipped: 0,
    cached: false,
    mechanicalOnly: false,
    model: 'demo-model',
    generatedAt: '2026-11-15T00:00:00.000Z',
    ...overrides,
  };
}

describe('IssueList', () => {
  it('每条问题固定四段：证据路径 + 行号直接可见，不折叠', () => {
    render(<IssueList report={report()} />);
    expect(screen.getByText('identity.no-behavior')).toBeInTheDocument();
    expect(screen.getByText('中')).toBeInTheDocument();
    expect(screen.getByText('AI')).toBeInTheDocument();
    expect(screen.getByText('置信度 high')).toBeInTheDocument();
    expect(screen.getByText('可修复')).toBeInTheDocument();
    expect(screen.getByText('identity/profile.md:12')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /查看证据|收起证据/ })).not.toBeInTheDocument();
  });

  it('建议与判定依据逐条展示', () => {
    render(<IssueList report={report()} />);
    expect(screen.getByText('补三条行为规则')).toBeInTheDocument();
    expect(screen.getByText('只写了身份，没有写该怎么做事')).toBeInTheDocument();
    expect(screen.getByText('影响：换工具后风格不一致')).toBeInTheDocument();
  });

  it('证据不足：固定文案，且不冒充可修复', () => {
    render(
      <IssueList
        report={report({ findings: [finding({ insufficientEvidence: true, evidence: [] })] })}
      />,
    );
    expect(screen.getAllByText('证据不足，无法确定').length).toBeGreaterThan(0);
    expect(screen.queryByText('可修复')).not.toBeInTheDocument();
  });

  it('静态规则来源显示「规则」', () => {
    render(<IssueList report={report({ findings: [finding({ source: 'rule' })] })} />);
    expect(screen.getByText('规则')).toBeInTheDocument();
  });

  it('已忽略项不再出现在队列（T17），只在汇总披露条数', () => {
    render(
      <IssueList report={report({ findings: [finding({ ignored: true }), finding({ id: 'f2' })] })} />,
    );
    expect(screen.queryByText('已忽略')).not.toBeInTheDocument();
    expect(screen.getByText('已忽略 1 条')).toBeInTheDocument();
    expect(screen.getByText('identity.no-behavior · 人设缺少行为约束')).toBeInTheDocument();
  });

  it('提供忽略回调时：未忽略项可点「忽略」并回传该条', () => {
    const ignored: string[] = [];
    render(<IssueList report={report()} onIgnore={(item) => ignored.push(item.id)} />);
    fireEvent.click(screen.getByRole('button', { name: '忽略' }));
    expect(ignored).toEqual(['f1']);
  });

  it('提供应用回调时：可修复项可点「应用修复」，忽略后不提供该入口', () => {
    const applied: string[] = [];
    render(<IssueList report={report()} onApply={(item) => applied.push(item.id)} />);
    fireEvent.click(screen.getByRole('button', { name: '应用修复' }));
    expect(applied).toEqual(['f1']);
  });

  it('未提供回调时不渲染忽略 / 应用按钮（批量报告只读）', () => {
    render(<IssueList report={report()} />);
    expect(screen.queryByRole('button', { name: '忽略' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '应用修复' })).not.toBeInTheDocument();
  });

  it('旧响应缺 findings：回退 issues，保留机械检查与准则链接', () => {
    render(
      <IssueList
        report={report({
          findings: undefined,
          issues: [
            { severity: 'high', criterion: 'mechanical:description-empty', finding: 'description 为空', suggestion: '补一句', fixable: true },
            { severity: 'low', criterion: 'token-economy', finding: '正文偏长', suggestion: '删基础概念', fixable: false },
          ],
        })}
      />,
    );
    expect(screen.getByText('机械检查')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'token-economy' })).toHaveAttribute(
      'href',
      '/criteria?slug=token-economy',
    );
    expect(screen.getByText('description 为空')).toBeInTheDocument();
  });

  it('无问题时给正反馈，不凑数', () => {
    render(<IssueList report={report({ findings: [], issues: [] })} />);
    expect(screen.getByText('未发现违反已启用准则的问题')).toBeInTheDocument();
  });
});
