/**
 * 非资产技能折叠入口测试（refactor-skill-overview T6）
 *
 * spec: 设计文档/changes/refactor-skill-overview/specs/skill-overview.spec.md（Scenario 2/10）
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ScopeSkillsPanel } from './ScopeSkillsPanel';
import { api } from '@/lib/api';
import type { SkillInfo, SkillListResult } from '@/types/api';

function skill(partial: Partial<SkillInfo> & { id: string; name: string }): SkillInfo {
  return {
    description: '',
    functionCategory: 'other',
    provenance: 'self',
    inLibrary: false,
    tool: 'trae',
    path: `/x/${partial.id}/SKILL.md`,
    version: '',
    functionSource: 'keyword',
    variants: 0,
    ...partial,
  };
}

function result(items: SkillInfo[]): SkillListResult {
  return {
    total: items.length,
    items,
    countByFunction: {
      coding: 0, writing: 0, browser: 0, data: 0, devops: 0,
      'ai-integration': 0, design: 0, research: 0, other: items.length,
    },
    countByProvenance: {},
    countByStatus: { in: 0, out: items.length },
    countByScope: { asset: 0, workspace: 0, environment: 0 },
  };
}

function renderPanel(ui: JSX.Element): ReturnType<typeof render> {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe('ScopeSkillsPanel', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('收起时不发请求', () => {
    const spy = vi.spyOn(api, 'listSkills').mockResolvedValue(result([]));
    renderPanel(
      <ScopeSkillsPanel scope="workspace" open={false} onToggle={() => undefined} count={68} selectedId={null} onSelect={() => undefined} />,
    );
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByText('工作区技能 68')).toBeInTheDocument();
  });

  it('工作区按 workspaceName 分组', async () => {
    vi.spyOn(api, 'listSkills').mockResolvedValue(
      result([
        skill({ id: 'a', name: 'a', workspaceName: 'Super Powers' }),
        skill({ id: 'b', name: 'b', workspaceName: 'Super Powers' }),
        skill({ id: 'c', name: 'c', workspaceName: 'Zhihu' }),
      ]),
    );
    renderPanel(
      <ScopeSkillsPanel scope="workspace" open onToggle={() => undefined} count={3} selectedId={null} onSelect={() => undefined} />,
    );
    expect(await screen.findByRole('heading', { level: 2, name: /Super Powers/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /Zhihu/ })).toBeInTheDocument();
  });

  it('环境按出处分组，顺序为市场安装 → 插件自带 → 官方内置', async () => {
    const spy = vi.spyOn(api, 'listSkills').mockResolvedValue(
      result([
        skill({ id: 'm', name: 'm', provenance: 'marketplace' }),
        skill({ id: 'p', name: 'p', provenance: 'plugin' }),
        skill({ id: 'b', name: 'b', provenance: 'builtin' }),
      ]),
    );
    renderPanel(
      <ScopeSkillsPanel scope="environment" open onToggle={() => undefined} count={3} selectedId={null} onSelect={() => undefined} />,
    );
    expect(await screen.findByRole('heading', { level: 2, name: /市场安装/ })).toBeInTheDocument();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent ?? '');
    expect(headings[0]).toContain('市场安装');
    expect(headings[1]).toContain('插件自带');
    expect(headings[2]).toContain('官方内置');
    expect(spy).toHaveBeenCalledWith({ scope: 'environment' });
  });
});
