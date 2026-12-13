import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Assets from './Assets';
import { api } from '@/lib/api';
import type { AssemblyLayer, AssemblyResponse, AssetListItem, ToolStatus } from '@/types/api';

vi.mock('./Vault', () => ({ default: (): JSX.Element => <div>vault-list-content</div> }));

const KEYS: AssemblyLayer['key'][] = ['identity', 'memory', 'catalog', 'tools', 'body', 'deep'];

function assembly(tool = 'vault', empty = false): AssemblyResponse {
  return {
    tool: { id: tool, name: tool === 'vault' ? '我的资产箱' : '接口工具名' },
    layers: KEYS.map((key, index) => ({
      key,
      label: `第 ${index + 1} 层`,
      mode: index < 4 ? 'always' : 'on-demand',
      support: 'supported',
      count: empty ? 0 : 1,
      tokens: empty ? 0 : 10,
      items: empty
        ? []
        : [{ id: `${key}/demo`, name: `${key} 条目`, category: 'demo', tokens: 10 }],
    })),
    totalAlwaysTokens: empty ? 0 : 40,
    incompleteLayers: [],
  };
}

function tool(name: string, overrides: Partial<ToolStatus> = {}): ToolStatus {
  return {
    name,
    installed: true,
    configDirExists: true,
    configDir: `/demo/${name}`,
    enabled: true,
    ...overrides,
  };
}

/** 清单行夹具（中性示例名，扩展字段与 T10 接口一致） */
function listItem(
  id: string,
  name: string,
  overrides: Partial<AssetListItem> = {},
): AssetListItem {
  return {
    id,
    name,
    category: 'rule',
    hubPath: id,
    source: 'manual',
    lastModifiedAt: '2026-10-01T00:00:00.000Z',
    size: 100,
    distributions: [],
    functionCategory: null,
    origin: 'vault',
    distribution: null,
    diagnosis: { state: 'not_diagnosed', label: '未诊断', issueCount: null },
    ...overrides,
  };
}

function LocationProbe(): JSX.Element {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

function renderAssets(path = '/assets'): ReturnType<typeof render> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/assets" element={<Assets />} />
          <Route path="/intake" element={<div>intake-page</div>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(api, 'getTools').mockResolvedValue({ tools: [] });
  vi.spyOn(api, 'getAssembly').mockImplementation(async (id) => assembly(id));
  vi.spyOn(api, 'listAssetsDetailed').mockResolvedValue({ items: [], total: 0 });
  vi.spyOn(api, 'getAssetCategories').mockResolvedValue({ categories: [], declaredAt: '2026-10-01T00:00:00.000Z' });
  vi.spyOn(api, 'getDistributions').mockResolvedValue({
    generatedAt: '2026-10-01T00:00:00.000Z',
    cached: false,
    partial: false,
    failedTools: [],
    index: {},
    projectTools: [],
  });
  vi.spyOn(api, 'getVaultRoot').mockResolvedValue({
    root: 'D:\\AssetPlex',
    source: 'pointer',
    envLocked: false,
    suggestedRoot: 'D:\\AssetPlex',
    onSystemDrive: false,
    isVault: true,
    exists: true,
    assetFileCount: 0,
    totalBytes: 0,
  });
  vi.spyOn(api, 'getAsset').mockImplementation(async (id: string) => ({
    ...listItem(id, id),
    content: '# 正文预览',
  }));
});

describe('Assets 装配视图与工具切换', () => {
  it('/assets 默认请求资产箱，仅显示真实已连接工具', async () => {
    vi.mocked(api.getTools).mockResolvedValue({
      tools: [
        tool('demo-tool'),
        tool('disabled-tool', { enabled: false }),
        tool('missing-tool', { installed: false, configDirExists: false, enabled: undefined }),
      ],
    });
    renderAssets();

    expect(await screen.findByTestId('assembly-view')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '资产查看' })).toBeInTheDocument();
    expect(api.getAssembly).toHaveBeenCalledWith('vault');
    const switcher = within(screen.getByRole('group', { name: '装配视角' }));
    expect(switcher.getByRole('button', { name: '我的资产箱' })).toHaveAttribute('aria-pressed', 'true');
    expect(switcher.getByRole('button', { name: 'demo-tool' })).toBeInTheDocument();
    expect(switcher.queryByRole('button', { name: 'disabled-tool' })).not.toBeInTheDocument();
    expect(switcher.queryByRole('button', { name: 'missing-tool' })).not.toBeInTheDocument();
    expect(screen.queryByText('连接工具后可看到各工具的实际装载顺序')).not.toBeInTheDocument();

    fireEvent.click(switcher.getByRole('button', { name: 'demo-tool' }));
    await waitFor(() => expect(api.getAssembly).toHaveBeenCalledWith('demo-tool'));
    expect(await screen.findByText('第 1 层')).toBeInTheDocument();
    expect(switcher.getByRole('button', { name: 'demo-tool' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(switcher.getByRole('button', { name: '我的资产箱' }));
    await waitFor(() => expect(api.getAssembly).toHaveBeenCalledTimes(3));
    expect(switcher.getByRole('button', { name: '我的资产箱' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('未连接工具时只显示资产箱并给出连接提示', async () => {
    renderAssets();
    await screen.findByTestId('assembly-view');

    const switcher = within(screen.getByRole('group', { name: '装配视角' }));
    expect(switcher.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByText('连接工具后可看到各工具的实际装载顺序')).toBeInTheDocument();
  });

  it('切到资产清单渲染表格，切回后恢复装配视图', async () => {
    vi.mocked(api.listAssetsDetailed).mockResolvedValue({ items: [listItem('rules/demo.md', '示例规则')], total: 1 });
    const user = userEvent.setup();
    renderAssets();
    await screen.findByTestId('assembly-view');
    await user.click(screen.getByRole('tab', { name: '清单视图' }));

    expect(await screen.findByRole('table', { name: '资产清单表格' })).toBeInTheDocument();
    expect(screen.queryByTestId('assembly-view')).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/assets?view=list');

    await user.click(screen.getByRole('tab', { name: '装配视图' }));
    expect(await screen.findByTestId('assembly-view')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: '资产清单表格' })).not.toBeInTheDocument();
  });

  it('切到清单视图后页头 H1 仍然存在', async () => {
    const user = userEvent.setup();
    renderAssets();
    await screen.findByTestId('assembly-view');
    await user.click(screen.getByRole('tab', { name: '清单视图' }));

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/assets?view=list'),
    );
    expect(screen.getByRole('heading', { level: 1, name: '资产查看' })).toBeInTheDocument();
  });

  it('清单视图下不渲染装配视角工具组', async () => {
    const user = userEvent.setup();
    renderAssets();
    await screen.findByTestId('assembly-view');
    await user.click(screen.getByRole('tab', { name: '清单视图' }));

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/assets?view=list'),
    );
    expect(screen.queryByRole('group', { name: '装配视角' })).toBeNull();
  });

  it('旧类别链接仍进入资产清单，并按类别过滤', async () => {
    vi.mocked(api.listAssetsDetailed).mockResolvedValue({
      items: [
        listItem('rules/a.md', '规则A', { category: 'rule' }),
        listItem('identity/me.md', '身份', { category: 'identity' }),
      ],
      total: 2,
    });
    renderAssets('/assets?category=rule');

    expect(await screen.findByText('规则A')).toBeInTheDocument();
    expect(screen.queryByText('身份')).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/assets?category=rule');
    expect(api.getAssembly).not.toHaveBeenCalled();
    expect(api.getTools).not.toHaveBeenCalled();
  });

  it('空资产箱显示唯一主动作并跳转 /intake', async () => {
    vi.mocked(api.getAssembly).mockResolvedValue(assembly('vault', true));
    renderAssets();
    expect(await screen.findByText('我的资产箱还没有资产')).toBeInTheDocument();
    expect(screen.queryByTestId('assembly-view')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: '去盘点' }));
    expect(await screen.findByText('intake-page')).toBeInTheDocument();
  });

  it('加载中不显示空态，失败后可重试', async () => {
    vi.mocked(api.getAssembly).mockRejectedValueOnce(new Error('读取失败'));
    renderAssets();

    expect(screen.getByText('正在读取装配数据…')).toBeInTheDocument();
    expect(screen.queryByText('我的资产箱还没有资产')).not.toBeInTheDocument();
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(/读取失败/)).toBeInTheDocument();
    fireEvent.click(within(alert).getByRole('button', { name: '重试' }));
    expect(await screen.findByTestId('assembly-view')).toBeInTheDocument();
    expect(api.getAssembly).toHaveBeenCalledTimes(2);
  });
});

describe('资产清单表格与筛选（D1/D3/D4/D5/D7）', () => {
  it('渲染七列与扩展单元格，非技能行职能显示「—」', async () => {
    vi.mocked(api.listAssetsDetailed).mockResolvedValue({
      items: [
        listItem('rules/demo.md', '示例规则', {
          origin: 'plugin',
          diagnosis: { state: 'issues', label: '2 项问题', issueCount: 2 },
          distribution: { synced: 2, total: 3, partial: false, tools: [] },
        }),
        listItem('skills/weekly/SKILL.md', '周报助手', {
          category: 'skill',
          functionCategory: 'writing',
          origin: 'builtin',
          diagnosis: { state: 'ok', label: '正常', issueCount: 0 },
        }),
      ],
      total: 2,
    });

    renderAssets('/assets?view=list');

    expect(await screen.findByRole('table', { name: '资产清单表格' })).toBeInTheDocument();
    const ruleRow = screen.getByTestId('asset-row-rules/demo.md');
    const skillRow = screen.getByTestId('asset-row-skills/weekly/SKILL.md');
    expect(within(ruleRow).getAllByRole('cell')[2]).toHaveTextContent('—');
    expect(within(ruleRow).getAllByRole('cell')[3]).toHaveTextContent('插件');
    expect(within(ruleRow).getAllByRole('cell')[4]).toHaveTextContent('2/3');
    expect(within(ruleRow).getAllByRole('cell')[6]).toHaveTextContent('2 项问题');
    expect(within(skillRow).getAllByRole('cell')[2]).toHaveTextContent('文档写作');
    expect(within(skillRow).getAllByRole('cell')[6]).toHaveTextContent('正常');
  });

  it('搜索与类别筛选叠加生效，计数分发变化（D4）', async () => {
    vi.mocked(api.listAssetsDetailed).mockResolvedValue({
      items: [
        listItem('rules/report.md', '写周报规则'),
        listItem('identity/me.md', '我的身份', { category: 'identity' }),
      ],
      total: 2,
    });

    renderAssets('/assets?view=list');

    expect(await screen.findByText('写周报规则')).toBeInTheDocument();
    expect(screen.getByText('共 2 项')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('搜索资产名称...'), { target: { value: '周报' } });
    expect(screen.getByText('写周报规则')).toBeInTheDocument();
    expect(screen.queryByText('我的身份')).not.toBeInTheDocument();
    expect(screen.getByText('共 1 项')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('按类别筛选'), { target: { value: 'rule' } });
    expect(screen.getByText('写周报规则')).toBeInTheDocument();
    expect(screen.getByText('共 1 项')).toBeInTheDocument();
  });

  it('资产箱为空与筛选无命中使用两种不同空态（D5）', async () => {
    const empty = renderAssets('/assets?view=list');

    expect(await screen.findByText('我的资产箱还没有资产')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '去盘点' })).toBeInTheDocument();
    expect(screen.queryByText('当前筛选无结果')).not.toBeInTheDocument();
    empty.unmount();

    vi.mocked(api.listAssetsDetailed).mockResolvedValue({
      items: [listItem('rules/demo.md', '示例规则')],
      total: 1,
    });
    renderAssets('/assets?view=list');
    await screen.findByText('示例规则');

    fireEvent.change(screen.getByPlaceholderText('搜索资产名称...'), { target: { value: '不存在' } });
    expect(screen.getByText('当前筛选无结果')).toBeInTheDocument();
    expect(screen.queryByText('我的资产箱还没有资产')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '清除筛选' }));
    expect(await screen.findByText('示例规则')).toBeInTheDocument();
  });

  it('旧版资产库已下线：旧链接重定向到清单，不再提供入口按钮（spec 06-B）', async () => {
    renderAssets('/assets?view=legacy');
    expect(await screen.findByText('我的资产箱还没有资产')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId('location')).toHaveTextContent('view=list');
    });
    expect(screen.queryByRole('button', { name: '旧版资产库' })).toBeNull();
    expect(screen.queryByText(/新建、编辑、删除、分发/)).toBeNull();
  });

  it('外部类别专用视图照常工作：/assets?category=skill 走旧版视图（D7）', async () => {
    renderAssets('/assets?category=skill');

    expect(await screen.findByText('vault-list-content')).toBeInTheDocument();
    expect(api.listAssetsDetailed).not.toHaveBeenCalled();
  });

  it('清单顶部提示 N 项没分发到全部工具，点击跳分发页（spec 06-A）', async () => {
    vi.mocked(api.listAssetsDetailed).mockResolvedValue({
      items: [
        listItem('rules/demo.md', '示例规则', {
          distribution: { synced: 1, total: 3, tools: [], partial: false },
        }),
      ],
      total: 1,
    });
    renderAssets('/assets?view=list');

    const link = await screen.findByRole('link', { name: '1 项没分发到全部工具' });
    expect(link).toHaveAttribute('href', '/distribution');
  });

  it('点击行写入 ?asset= 链接（D6 前半）', async () => {
    vi.mocked(api.listAssetsDetailed).mockResolvedValue({
      items: [listItem('rules/demo.md', '示例规则')],
      total: 1,
    });
    renderAssets('/assets?view=list');

    fireEvent.click(await screen.findByTestId('asset-row-rules/demo.md'));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('asset=rules%2Fdemo.md'),
    );
  });
});

describe('资产详情抽屉与链接（D6/E1/E3）', () => {
  it('带 asset 链接直接打开抽屉，刷新后仍恢复同一资产', async () => {
    vi.mocked(api.listAssetsDetailed).mockResolvedValue({
      items: [listItem('rules/demo.md', '示例规则')],
      total: 1,
    });
    renderAssets('/assets?view=list&asset=rules%2Fdemo.md');

    const dialog = await screen.findByRole('dialog', { name: '资产详情' });
    expect(within(dialog).getByRole('heading', { name: '示例规则' })).toBeInTheDocument();
    expect(await within(dialog).findByRole('heading', { name: '正文预览' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('asset=rules%2Fdemo.md');
  });

  it('资产不存在时提示「资产不存在或已被移动」，不白屏', async () => {
    vi.mocked(api.listAssetsDetailed).mockResolvedValue({
      items: [listItem('rules/demo.md', '示例规则')],
      total: 1,
    });
    renderAssets('/assets?view=list&asset=rules%2Fmissing.md');

    expect(await screen.findByText('资产不存在或已被移动')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: '资产清单表格' })).toBeInTheDocument();
  });

  it('Esc 关闭后焦点归还触发行，并回到原滚动位置', async () => {
    vi.mocked(api.listAssetsDetailed).mockResolvedValue({
      items: [listItem('rules/demo.md', '示例规则')],
      total: 1,
    });
    renderAssets('/assets?view=list');

    const row = await screen.findByTestId('asset-row-rules/demo.md');
    const scroll = screen.getByTestId('asset-list-scroll');
    Object.defineProperty(scroll, 'scrollTop', { value: 320, writable: true });

    row.focus();
    fireEvent.click(row);

    const dialog = await screen.findByRole('dialog', { name: '资产详情' });
    expect(await within(dialog).findByRole('heading', { name: '正文预览' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: '资产详情' })).not.toBeInTheDocument(),
    );
    expect(scroll.scrollTop).toBe(320);
    expect(document.activeElement).toBe(row);
    expect(screen.getByTestId('location')).not.toHaveTextContent('asset=');
  });
});

describe('装配层条目接入详情抽屉（C6）', () => {
  it('点击装配层条目打开抽屉，保持装配视图并写入 view=assembly&asset=', async () => {
    vi.mocked(api.listAssetsDetailed).mockResolvedValue({
      items: [listItem('identity/demo', '身份资产', { category: 'identity' })],
      total: 1,
    });
    renderAssets('/assets');

    const layer = await screen.findByTestId('assembly-layer-identity');
    const trigger = within(layer).getByRole('button', { name: /identity 条目/ });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: '资产详情' });
    expect(within(dialog).getByRole('heading', { name: '身份资产' })).toBeInTheDocument();
    expect(await within(dialog).findByRole('heading', { name: '正文预览' })).toBeInTheDocument();
    expect(screen.getByTestId('assembly-view')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: '资产清单表格' })).not.toBeInTheDocument();
    const location = screen.getByTestId('location');
    expect(location).toHaveTextContent('view=assembly');
    expect(location).toHaveTextContent('asset=identity%2Fdemo');
  });

  it('Esc 关闭后焦点归还装配条目，并回到原滚动位置', async () => {
    vi.mocked(api.listAssetsDetailed).mockResolvedValue({
      items: [listItem('identity/demo', '身份资产', { category: 'identity' })],
      total: 1,
    });
    renderAssets('/assets');

    const layer = await screen.findByTestId('assembly-layer-identity');
    const trigger = within(layer).getByRole('button', { name: /identity 条目/ });
    const scroll = screen.getByTestId('assembly-scroll');
    Object.defineProperty(scroll, 'scrollTop', { value: 240, writable: true });

    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: '资产详情' });
    expect(await within(dialog).findByRole('heading', { name: '正文预览' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: '资产详情' })).not.toBeInTheDocument(),
    );
    expect(scroll.scrollTop).toBe(240);
    expect(document.activeElement).toBe(trigger);
    expect(screen.getByTestId('location')).not.toHaveTextContent('asset=');
    expect(screen.getByTestId('assembly-view')).toBeInTheDocument();
  });

  it('装配条目在清单中找不到时提示「资产不存在或已被移动」，不白屏', async () => {
    renderAssets('/assets');

    const layer = await screen.findByTestId('assembly-layer-identity');
    fireEvent.click(within(layer).getByRole('button', { name: /identity 条目/ }));

    expect(await screen.findByText('资产不存在或已被移动')).toBeInTheDocument();
    expect(screen.getByTestId('assembly-view')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: '资产详情' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '关闭' }));
    expect(screen.queryByText('资产不存在或已被移动')).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).not.toHaveTextContent('asset=');
  });
});
