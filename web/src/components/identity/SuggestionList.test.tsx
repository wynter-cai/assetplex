import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SuggestionList } from './SuggestionList';
import type { DiagnosisSuggestion } from '@/types/api';

const suggestions: DiagnosisSuggestion[] = [
  {
    id: 's1',
    ruleId: 'ID-03',
    severity: 'high',
    confidence: 'high',
    title: '成功标准缺信息不足分支',
    finding: '只规定有结论时怎么交付',
    impact: '缺数据时可能硬编结论',
    suggestion: '补信息不足先列缺口',
    evidence: [{ line: 12, snippet: '- 成功标准：每次输出给出结论' }],
    patch: { before: '- 成功标准：给出结论', after: '- 成功标准：给出结论；信息不足先列缺口' },
  },
  {
    id: 's2',
    ruleId: 'ID-04',
    severity: 'medium',
    confidence: 'medium',
    title: '「专业」无法判定',
    finding: '语气只有形容词',
    impact: '不同模型理解不一致',
    suggestion: '改成可观察项',
    evidence: [],
    insufficientEvidence: true,
  },
];

function renderList(
  selected: ReadonlySet<string>,
  onToggle = vi.fn(),
  onToggleAll = vi.fn(),
  notice: string | null = null,
  aiConfigured = false,
  provenance: { model: string; sentChars: number; cached: boolean; generatedAt: string } | null = null,
): ReturnType<typeof render> {
  return render(
    <MemoryRouter>
      <SuggestionList
        suggestions={suggestions}
        selected={selected}
        onToggle={onToggle}
        onToggleAll={onToggleAll}
        onIgnore={vi.fn()}
        onIgnorePermanent={vi.fn()}
        onIgnoreAll={vi.fn()}
        onApply={vi.fn()}
        onEdit={vi.fn()}
        applying={false}
        notice={notice}
        aiConfigured={aiConfigured}
        provenance={provenance}
        skippedCount={1}
      />
    </MemoryRouter>,
  );
}

describe('SuggestionList（T12）', () => {
  it('默认未勾选，采纳按钮禁用，计数为 0', () => {
    renderList(new Set());
    expect(screen.getByText('已选 0 / 2 条')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '采纳 0 条并保存为新版' })).toBeDisabled();
  });

  it('全选后计数与按钮文案同步', () => {
    renderList(new Set(['s1', 's2']));
    expect(screen.getByText('已选 2 / 2 条')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '取消全选' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '采纳 2 条并保存为新版' })).toBeEnabled();
  });

  it('仅静态时给出可点击的 AI 配置入口', () => {
    renderList(new Set(), vi.fn(), vi.fn(), '本次只跑了静态规则，语义未评估。', false);
    expect(screen.getByRole('link', { name: '去配置 AI' })).toHaveAttribute('href', '/settings');
  });

  it('已配置 AI 但语义未完成时提示检查设置', () => {
    renderList(new Set(), vi.fn(), vi.fn(), '已配置 AI，但本次语义检查未完成。', true);
    expect(screen.getByRole('link', { name: '检查 AI 设置' })).toBeInTheDocument();
  });

  it('AI 成功参与时展示模型、字数与时间，让用户确认调用成功', () => {
    renderList(new Set(), vi.fn(), vi.fn(), null, true, {
      model: 'demo-model',
      sentChars: 6173,
      cached: false,
      generatedAt: '2026-11-21T14:30:00.000Z',
    });
    const line = screen.getByTestId('diagnosis-provenance');
    expect(line).toHaveTextContent('AI 语义已参与');
    expect(line).toHaveTextContent('demo-model');
    expect(line).toHaveTextContent('6,173 字');
  });

  it('证据行号、证据不足标记与并排差异都可见', () => {
    renderList(new Set());
    expect(screen.getByText('第 12 行：')).toBeInTheDocument();
    expect(screen.getByText('证据不足')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '查看差异' }));
    expect(screen.getByTestId('suggestion-diff')).toBeInTheDocument();
    expect(screen.getByText('- - 成功标准：给出结论')).toBeInTheDocument();
    expect(screen.getByText('+ - 成功标准：给出结论；信息不足先列缺口')).toBeInTheDocument();
  });
});
