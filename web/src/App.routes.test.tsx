/**
 * 路由骨架与旧地址重定向测试（redesign-asset-lifecycle T4）
 *
 * spec: specs/asset-lifecycle.spec.md Scenario A2 / A3
 * 断言：旧地址逐条替换式落到新地址；未知路径落 `/assets`；新一级路由渲染对应页面。
 * 页面与布局全部打桩，只验证路由映射本身。
 */

import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  MemoryRouter,
  useLocation,
  useNavigate,
  useNavigationType,
} from 'react-router-dom';
import App from './App';

vi.mock('./components/layout/AppLayout', async () => {
  const { Outlet } = await import('react-router-dom');
  return { AppLayout: (): JSX.Element => <Outlet /> };
});

vi.mock('./components/onboarding/FirstRunGate', () => ({
  FirstRunGate: ({ children }: { children: JSX.Element }): JSX.Element => <>{children}</>,
}));

vi.mock('./components/ui/toast', () => ({ Toaster: (): null => null }));

vi.mock('./pages/Assets', () => ({ default: (): JSX.Element => <div>page-assets</div> }));
vi.mock('./pages/Connections', () => ({ default: (): JSX.Element => <div>page-connections</div> }));
vi.mock('./pages/Distribution', () => ({ default: (): JSX.Element => <div>page-distribution</div> }));
vi.mock('./pages/Import', () => ({ default: (): JSX.Element => <div>page-import</div> }));
vi.mock('./pages/Intake', () => ({ default: (): JSX.Element => <div>page-intake</div> }));
vi.mock('./pages/Discover', () => ({ default: (): JSX.Element => <div>page-discover</div> }));
vi.mock('./pages/Settings', () => ({ default: (): JSX.Element => <div>page-settings</div> }));
vi.mock('./pages/Projects', () => ({ default: (): JSX.Element => <div>page-projects</div> }));
vi.mock('./pages/Duplicates', () => ({ default: (): JSX.Element => <div>page-duplicates</div> }));
vi.mock('./pages/Diagnosis', () => ({
  default: (): JSX.Element => <div>page-diagnosis</div>,
}));
vi.mock('./pages/QualityCenter', () => ({
  default: (): JSX.Element => <div>page-quality-center</div>,
}));
vi.mock('./pages/QualityRules', () => ({
  default: (): JSX.Element => <div>page-quality-rules</div>,
}));
vi.mock('./pages/QualityBatch', () => ({
  default: (): JSX.Element => <div>page-quality-batch</div>,
}));
vi.mock('./components/criteria/CriteriaView', () => ({
  CriteriaView: (): JSX.Element => <div>page-quality-criteria</div>,
}));
vi.mock('./pages/Activities', () => ({ default: (): JSX.Element => <div>page-activities</div> }));
vi.mock('./pages/Onboarding', () => ({ default: (): JSX.Element => <div>page-onboarding</div> }));
vi.mock('./pages/IdentityWorkbench', () => ({
  default: (): JSX.Element => <div>page-identity-workbench</div>,
}));

/** 地址探针：必须同时显示 pathname 与 search，才能断言 `/assets?category=skill` */
function LocationProbe(): JSX.Element {
  const location = useLocation();
  const navigationType = useNavigationType();
  return (
    <div data-testid="location" data-nav-type={navigationType}>
      {location.pathname + location.search + location.hash}
    </div>
  );
}

/** 历史探针：模拟「点旧地址链接 → 浏览器后退」的完整路径 */
function HistoryProbe(): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <div>
      <div data-testid="probe-location">{location.pathname}</div>
      <button type="button" onClick={() => navigate('/governance')}>
        去旧治理地址
      </button>
      <button type="button" onClick={() => navigate(-1)}>
        后退
      </button>
    </div>
  );
}

function renderAt(path: string): ReturnType<typeof render> {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const REDIRECTS: ReadonlyArray<readonly [string, string]> = [
  ['/vault', '/assets'],
  ['/vault/identity', '/identity'],
  ['/vault/criteria', '/diagnosis/criteria'],
  ['/vault/skill', '/assets?category=skill'],
  ['/rules', '/assets?category=rule'],
  ['/skills', '/assets?category=skill'],
  ['/mcp', '/assets?category=mcp'],
  ['/quality', '/diagnosis'],
  ['/quality/batch', '/diagnosis/batch'],
  ['/quality/rules', '/diagnosis/rules'],
  ['/quality/criteria', '/diagnosis/criteria'],
  ['/governance', '/diagnosis'],
  ['/governance/batch', '/diagnosis/batch'],
  ['/connections', '/distribution/tools'],
  ['/tools', '/distribution/tools'],
  ['/sync', '/distribution'],
  ['/swap', '/distribution'],
  ['/activities', '/settings/activity'],
  ['/import', '/intake'],
  ['/duplicates', '/diagnosis/duplicates'],
  ['/legacy/dashboard', '/assets'],
];

describe('App 旧 URL 重定向（spec A2）', () => {
  it.each(REDIRECTS)('%s 替换式跳转到 %s', async (from, to) => {
    renderAt(from);
    const probe = await screen.findByTestId('location');
    await waitFor(() => expect(probe.textContent).toBe(to));
    // 替换式：导航类型为 REPLACE，用户按返回不会被弹回旧地址
    expect(probe.dataset.navType).toBe('REPLACE');
  });

  it('旧治理地址保留查询串与锚点', async () => {
    renderAt('/governance/rules?tab=ignored#top');
    const probe = await screen.findByTestId('location');
    await waitFor(() => expect(probe.textContent).toBe('/diagnosis/rules?tab=ignored#top'));
  });

  it('/vault/:category 保留其余查询参数，只补 category', async () => {
    renderAt('/vault/skill?q=weekly');
    const probe = await screen.findByTestId('location');
    await waitFor(() => expect(probe.textContent).toBe('/assets?q=weekly&category=skill'));
  });

  it('未知路径落到 /assets，且为替换式', async () => {
    renderAt('/no-such-page');
    const probe = await screen.findByTestId('location');
    await waitFor(() => expect(probe.textContent).toBe('/assets'));
    expect(probe.dataset.navType).toBe('REPLACE');
    expect(await screen.findByText('page-assets')).toBeInTheDocument();
  });
});

describe('App 新一级路由（spec A2/A3）', () => {
  it('/ 在首跑守卫放行后替换式落到 /assets', async () => {
    renderAt('/');
    const probe = await screen.findByTestId('location');
    await waitFor(() => expect(probe.textContent).toBe('/assets'));
    expect(probe.dataset.navType).toBe('REPLACE');
    expect(await screen.findByText('page-assets')).toBeInTheDocument();
  });

  it.each([
    ['/assets', 'page-assets'],
    ['/intake', 'page-intake'],
    ['/diagnosis', 'page-diagnosis'],
    ['/diagnosis/report', 'page-quality-center'],
    ['/diagnosis/batch', 'page-quality-batch'],
    ['/diagnosis/rules', 'page-quality-rules'],
    ['/diagnosis/criteria', 'page-quality-criteria'],
    ['/diagnosis/duplicates', 'page-duplicates'],
    ['/distribution', 'page-distribution'],
    ['/distribution/tools', 'page-connections'],
    ['/settings', 'page-settings'],
    ['/settings/activity', 'page-activities'],
    ['/identity', 'page-identity-workbench'],
    ['/projects', 'page-projects'],
    ['/discover', 'page-discover'],
  ])('%s 直接渲染对应页面（不跳转）', async (path, text) => {
    renderAt(path);
    const probe = await screen.findByTestId('location');
    expect(probe.textContent).toBe(path);
    expect(probe.dataset.navType).toBe('POP');
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});

describe('App 旧治理地址后退不会弹回（spec A2）', () => {
  it('从 /assets 进入 /governance 后后退回到 /assets', async () => {
    render(
      <MemoryRouter initialEntries={['/assets']}>
        <App />
        <HistoryProbe />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: '去旧治理地址' }));
    await waitFor(() =>
      expect(screen.getByTestId('probe-location').textContent).toBe('/diagnosis'),
    );
    expect(await screen.findByText('page-diagnosis')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '后退' }));
    await waitFor(() => expect(screen.getByTestId('probe-location').textContent).toBe('/assets'));
    expect(await screen.findByText('page-assets')).toBeInTheDocument();
  });
});
