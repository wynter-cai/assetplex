import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Sidebar } from './Sidebar';
import { api } from '@/lib/api';
import { APP_VERSION } from '@/lib/app-version';
import { HOME_DASHBOARD_QUERY_KEY } from '@/lib/use-home-dashboard';
import { resolveNavSummary } from './nav-items';
import type { HomeDashboardResponse } from '@/types/api';

/**
 * Sidebar 组件测试（redesign-asset-lifecycle T4，spec A1/A4）
 *
 * 主区四项单链接：资产收纳 / 资产查看 / 资产诊断 / 分发同步。
 * 底部：新手引导 / 系统设置 / 版本号。旧一级名不得再出现。
 */

function makeDashboard(total: number | null): HomeDashboardResponse {
  return {
    generatedAt: '2026-11-15T00:00:00.000Z',
    hubInitialized: true,
    status: {
      healthScore: 80,
      healthGrade: 'good',
      totalAssets: 10,
      unsyncedCount: 1,
      lastBackupAt: null,
      backupState: 'none',
    },
    issues: { available: total !== null, total, bySeverity: null, items: [] },
    tools: [],
    recentActivity: [],
    healthComputedAt: '2026-11-15T00:00:00.000Z',
    partial: false,
    failedTools: [],
  };
}

interface RenderOptions {
  /** 预置首页聚合缓存（undefined = 从未加载过首页） */
  dashboardTotal?: number | null;
}

function renderSidebar(initialPath = '/', options: RenderOptions = {}): ReturnType<typeof render> {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (options.dashboardTotal !== undefined) {
    queryClient.setQueryData(HOME_DASHBOARD_QUERY_KEY, makeDashboard(options.dashboardTotal));
  }
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Sidebar />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Sidebar — 四项一级导航（spec A1）', () => {
  it('主区自上而下为 资产收纳 / 资产查看 / 资产诊断 / 分发同步', () => {
    renderSidebar();
    const nav = screen.getByRole('navigation', { name: '主导航' });
    const text = nav.textContent ?? '';
    const order = ['资产收纳', '资产查看', '资产诊断', '分发同步'].map((label) =>
      text.indexOf(label),
    );
    order.forEach((index) => expect(index).toBeGreaterThanOrEqual(0));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('四项都是单链接，指向 /intake /assets /diagnosis /distribution', () => {
    renderSidebar();
    const expected: Array<[string, string]> = [
      ['资产收纳', '/intake'],
      ['资产查看', '/assets'],
      ['资产诊断', '/diagnosis'],
      ['分发同步', '/distribution'],
    ];
    for (const [label, to] of expected) {
      expect(screen.getByRole('link', { name: new RegExp(label) })).toHaveAttribute('href', to);
    }
    // 单链接：主区内不再有展开按钮
    expect(screen.getByRole('navigation', { name: '主导航' }).querySelector('button')).toBeNull();
  });

  it('旧一级名（总览 / 资产库 / 质量中心 / 连接与分发 / 活动）不再出现', () => {
    renderSidebar('/assets');
    for (const oldName of ['总览', '资产库', '质量中心', '连接与分发', '活动']) {
      expect(screen.queryByText(oldName)).not.toBeInTheDocument();
    }
    expect(screen.queryByRole('link', { name: '活动' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '设置' })).not.toBeInTheDocument();
  });

  it('不再渲染类别子项与子项地标', () => {
    // 类别清单接口不再被侧栏调用
    const categoriesSpy = vi.spyOn(api, 'getAssetCategories');
    renderSidebar('/assets');
    expect(screen.queryByRole('navigation', { name: '资产类别' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: '质量中心子项' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: '连接与分发子项' })).not.toBeInTheDocument();
    expect(categoriesSpy).not.toHaveBeenCalled();
  });

  it('底部固定区为 新手引导 / 系统设置 / 版本号', () => {
    renderSidebar();
    expect(screen.getByTestId('nav-onboarding')).toHaveAttribute('href', '/onboarding');
    expect(screen.getByRole('link', { name: '系统设置' })).toHaveAttribute('href', '/settings');
    expect(screen.getByText(new RegExp(APP_VERSION))).toBeInTheDocument();
    expect(screen.getByText('AssetPlex')).toBeInTheDocument();
  });
});

describe('Sidebar — 当前页高亮（spec A1/A4）', () => {
  it.each([
    ['/intake', '资产收纳'],
    ['/assets', '资产查看'],
    ['/diagnosis/rules', '资产诊断'],
    ['/distribution/tools', '分发同步'],
  ])('%s 高亮其一级项「%s」', (path, label) => {
    renderSidebar(path);
    expect(screen.getByRole('link', { name: new RegExp(label) })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const others = ['资产收纳', '资产查看', '资产诊断', '分发同步'].filter(
      (item) => item !== label,
    );
    for (const other of others) {
      expect(screen.getByRole('link', { name: new RegExp(other) })).not.toHaveAttribute(
        'aria-current',
      );
    }
  });

  it('/settings/activity 高亮底部「系统设置」', () => {
    renderSidebar('/settings/activity');
    expect(screen.getByRole('link', { name: '系统设置' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

describe('Sidebar — 资产诊断徽标（navigation Scenario 3.1–3.3）', () => {
  it('待治理为 12 时，资产诊断链接显示 12（与首页状态条同源）', () => {
    renderSidebar('/', { dashboardTotal: 12 });
    const badge = screen.getByLabelText('12 项待治理');
    expect(badge).toHaveTextContent('12');
    const diagnosisLink = screen.getByRole('link', { name: /资产诊断/ });
    expect(within(diagnosisLink).getByText('12')).toBeInTheDocument();
  });

  it('待治理为 0 时不显示徽标', () => {
    renderSidebar('/', { dashboardTotal: 0 });
    expect(screen.queryByLabelText(/项待治理/)).not.toBeInTheDocument();
  });

  it('数据未加载（或读取失败）时不显示徽标，也不额外请求接口', () => {
    const spy = vi.spyOn(api, 'getHomeDashboard');
    renderSidebar('/settings');
    expect(screen.queryByLabelText(/项待治理/)).not.toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it('待治理不可用（total 为 null）时不显示徽标', () => {
    renderSidebar('/', { dashboardTotal: null });
    expect(screen.queryByLabelText(/项待治理/)).not.toBeInTheDocument();
  });
});

describe('Sidebar — 窄屏摘要（spec A4）', () => {
  it('按一级路径返回新一级名，未识别路径回退资产收纳', () => {
    expect(resolveNavSummary('/intake')).toBe('资产收纳');
    expect(resolveNavSummary('/assets')).toBe('资产查看');
    expect(resolveNavSummary('/diagnosis/rules')).toBe('资产诊断');
    expect(resolveNavSummary('/distribution/tools')).toBe('分发同步');
    expect(resolveNavSummary('/settings/activity')).toBe('系统设置');
    expect(resolveNavSummary('/no-such-page')).toBe('资产收纳');
  });
});

describe('Sidebar — 语义与无障碍（navigation Scenario 6.1/6.2）', () => {
  it('不存在按钮嵌套在链接内的非法结构', () => {
    const { container } = renderSidebar('/assets');
    expect(container.querySelectorAll('a button')).toHaveLength(0);
  });

  it('地标有名字：侧边栏、主导航', () => {
    renderSidebar('/assets');
    expect(screen.getByRole('complementary', { name: '侧边栏' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: '主导航' })).toBeInTheDocument();
  });
});
