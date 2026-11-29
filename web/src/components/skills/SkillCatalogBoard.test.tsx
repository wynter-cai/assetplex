/**
 * 技能全貌看板测试（refactor-skill-overview T5）
 *
 * spec: 设计文档/changes/refactor-skill-overview/specs/skill-overview.spec.md（Scenario 4-8）
 * 覆盖：chips 计数与点击、用途单列且只显示有内容分组、零值不展示、
 *      动作收敛到展开区、降级与键盘可达。
 */

import { describe, it, expect, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SkillCatalogBoard } from './SkillCatalogBoard';
import type { SkillCatalogGroup, SkillCatalogOverview, SkillInfo } from '@/types/api';

function group(partial: Partial<SkillCatalogGroup> & { key: string; label: string; count: number }): SkillCatalogGroup {
  return {
    latestModifiedAt: null,
    diagnosis: { unchecked: 0, stale: 0, healthy: 0, needsAttention: 0, atRisk: 0 },
    ...partial,
  };
}

const overview: SkillCatalogOverview = {
  generatedAt: '2026-11-22T02:00:00.000Z',
  scope: 'asset',
  total: 4,
  groups: {
    function: [
      group({
        key: 'coding',
        label: '编码开发',
        count: 2,
        latestModifiedAt: '2026-11-21T08:00:00.000Z',
        diagnosis: { unchecked: 2, stale: 0, healthy: 0, needsAttention: 0, atRisk: 0 },
      }),
      group({
        key: 'writing',
        label: '文档写作',
        count: 1,
        latestModifiedAt: '2026-11-20T08:00:00.000Z',
        diagnosis: { unchecked: 0, stale: 0, healthy: 1, needsAttention: 0, atRisk: 0 },
      }),
      group({ key: 'data', label: '数据处理', count: 0 }),
      group({ key: 'other', label: '其他', count: 1, diagnosis: { unchecked: 1, stale: 0, healthy: 0, needsAttention: 0, atRisk: 0 } }),
    ],
  },
  countByStatus: { in: 3, out: 1 },
  countByScope: { asset: 4, workspace: 68, environment: 346 },
  recent: [],
  diagnosis: { checked: 1, stale: 0, unchecked: 3, atRisk: 0, needsAttention: 0, healthy: 1, issues: { high: 0, medium: 0, low: 0 } },
  aiClassify: { aiConfigured: false, pending: 0, cacheHits: 0, needCall: 0 },
};

function skill(partial: Partial<SkillInfo> & { id: string; name: string }): SkillInfo {
  return {
    description: '',
    functionCategory: 'coding',
    provenance: 'self',
    inLibrary: true,
    tool: 'hub',
    path: `skills/${partial.id}/SKILL.md`,
    version: '',
    functionSource: 'keyword',
    variants: 0,
    provenanceGroup: 'self',
    provenanceBasis: 'directory',
    functionBasis: 'keyword',
    ...partial,
  };
}

const items: SkillInfo[] = [
  skill({ id: 'demo-a', name: 'demo-a', lastModifiedAt: '2026-11-21T08:00:00.000Z' }),
  skill({ id: 'demo-b', name: 'demo-b', lastModifiedAt: '2026-11-19T08:00:00.000Z' }),
  skill({ id: 'demo-d', name: 'demo-d', functionCategory: 'writing' }),
  skill({ id: 'demo-o', name: 'demo-o', functionCategory: 'other' }),
];

function renderBoard(overrides: Partial<ComponentProps<typeof SkillCatalogBoard>> = {}): ReturnType<typeof render> {
  return render(<SkillCatalogBoard overview={overview} items={items} {...overrides} />);
}

describe('SkillCatalogBoard 来源 chips（Scenario 4）', () => {
  it('一行展示四个来源计数，不再有三分组行', () => {
    renderBoard();
    expect(screen.getByText('资产技能 4 个')).toBeInTheDocument();
    expect(screen.getByTestId('catalog-chip-library')).toHaveTextContent('我的库3');
    expect(screen.getByTestId('catalog-chip-personal')).toHaveTextContent('个人目录1');
    expect(screen.getByTestId('catalog-chip-workspace')).toHaveTextContent('工作区68');
    expect(screen.getByTestId('catalog-chip-environment')).toHaveTextContent('本机环境346');
    expect(screen.queryByText('按来源')).not.toBeInTheDocument();
    expect(screen.queryByText('自建')).not.toBeInTheDocument();
  });

  it('我的库 / 个人目录点击切换库状态筛选；工作区 / 环境点击展开折叠区', () => {
    const onToggleStatus = vi.fn();
    const onToggleWorkspace = vi.fn();
    const onToggleEnvironment = vi.fn();
    renderBoard({ onToggleStatus, onToggleWorkspace, onToggleEnvironment });

    fireEvent.click(screen.getByTestId('catalog-chip-library'));
    fireEvent.click(screen.getByTestId('catalog-chip-personal'));
    fireEvent.click(screen.getByTestId('catalog-chip-workspace'));
    fireEvent.click(screen.getByTestId('catalog-chip-environment'));

    expect(onToggleStatus.mock.calls).toEqual([['in'], ['out']]);
    expect(onToggleWorkspace).toHaveBeenCalledTimes(1);
    expect(onToggleEnvironment).toHaveBeenCalledTimes(1);
  });

  it('当前筛选与展开态驱动 chip 高亮', () => {
    renderBoard({ statusFilter: 'in', workspaceOpen: true });
    expect(screen.getByTestId('catalog-chip-library')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('catalog-chip-workspace')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('catalog-chip-personal')).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('SkillCatalogBoard 用途单列（Scenario 5-6）', () => {
  it('只展示有内容的分组，空分组不占行；用途为单列', () => {
    renderBoard();
    expect(screen.getByTestId('catalog-group-function-coding')).toBeInTheDocument();
    expect(screen.getByTestId('catalog-group-function-writing')).toBeInTheDocument();
    expect(screen.getByTestId('catalog-group-function-other')).toBeInTheDocument();
    expect(screen.queryByTestId('catalog-group-function-data')).not.toBeInTheDocument();
    expect(screen.getByText('按用途')).toBeInTheDocument();
  });

  it('全部未体检时只显示「未体检 N」，不显示零值状态', () => {
    renderBoard();
    const coding = screen.getByTestId('catalog-group-function-coding');
    expect(coding).toHaveTextContent('未体检 2');
    expect(coding).not.toHaveTextContent('有风险 0');
    expect(coding).not.toHaveTextContent('需关注 0');
    expect(coding).not.toHaveTextContent('健康 0');
  });

  it('已体检分组只显示非零状态', () => {
    renderBoard();
    const writing = screen.getByTestId('catalog-group-function-writing');
    expect(writing).toHaveTextContent('健康 1');
    expect(writing).not.toHaveTextContent('未体检 0');
  });

  it('摘要统计不可用时显示「统计暂不可用」，不填 0 冒充', () => {
    renderBoard({ overview: { ...overview, partial: { diagnosisUnavailable: true } } });
    expect(screen.getByTestId('catalog-group-function-coding')).toHaveTextContent('诊断分布统计暂不可用');
  });
});

describe('SkillCatalogBoard 展开与动作收敛（Scenario 7）', () => {
  it('默认收起；折叠行无诊断/分发按钮，展开后出现', () => {
    renderBoard({ onDiagnoseGroup: vi.fn(), onDistributeGroup: vi.fn() });
    expect(screen.queryByRole('button', { name: /诊断本类/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '展开编码开发分组' }));
    expect(screen.getByRole('button', { name: /诊断本类/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /分发本类/ })).toBeInTheDocument();
  });

  it('点一行只展开该行，列表按最近更新倒序', () => {
    renderBoard();
    fireEvent.click(screen.getByRole('button', { name: '展开编码开发分组' }));
    expect(screen.getByRole('button', { name: '收起编码开发分组' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: '展开文档写作分组' })).toHaveAttribute('aria-expanded', 'false');
    const names = screen
      .getAllByRole('button', { name: /demo-/ })
      .map((el) => el.textContent ?? '');
    expect(names[0]).toContain('demo-a');
    expect(names[1]).toContain('demo-b');
  });

  it('分组动作把本组技能交给回调', () => {
    const onDiagnoseGroup = vi.fn();
    const onDistributeGroup = vi.fn();
    renderBoard({ onDiagnoseGroup, onDistributeGroup });
    fireEvent.click(screen.getByRole('button', { name: '展开编码开发分组' }));
    fireEvent.click(screen.getByRole('button', { name: /诊断本类/ }));
    fireEvent.click(screen.getByRole('button', { name: /分发本类/ }));
    expect(onDiagnoseGroup.mock.calls[0][0].map((s: SkillInfo) => s.id)).toEqual(['demo-a', 'demo-b']);
    expect(onDistributeGroup.mock.calls[0][0].map((s: SkillInfo) => s.id)).toEqual(['demo-a', 'demo-b']);
  });

  it('键盘可达：焦点在分组行时 Enter / Space 均可展开收起', async () => {
    const user = userEvent.setup();
    renderBoard();
    const coding = screen.getByRole('button', { name: '展开编码开发分组' });
    coding.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: '收起编码开发分组' })).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard(' ');
    expect(screen.getByRole('button', { name: '展开编码开发分组' })).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('SkillCatalogBoard 降级', () => {
  it('统计接口失败只降级看板：显示原因与重试入口', () => {
    const onRetry = vi.fn();
    renderBoard({ overview: undefined, error: new Error('network down'), onRetry });
    expect(screen.getByText(/统计暂不可用/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
