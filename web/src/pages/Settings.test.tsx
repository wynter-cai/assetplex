/**
 * 设置页分区与口径测试（fix-trust-and-consistency I6 + redesign-asset-lifecycle T14）
 *
 * spec: 断言界面版本 === package.json 版本；设置页无 hybrid / 工具 id 直出；
 * Scenario I1：四个分区（模型配置 / 资产箱目录 / 版本与回退 / 脚本执行开关）+ 操作记录入口。
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, type RenderResult } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import Settings from './Settings';
import { api } from '@/lib/api';
import { APP_VERSION } from '@/lib/app-version';
import { SCRIPT_EXECUTION_KEY } from '@/components/settings/ScriptExecutionCard';
import type { HubConfig } from '@/types/api';

vi.mock('@/lib/api', () => ({
  api: {
    getHubConfig: vi.fn(),
    saveHubConfig: vi.fn(),
    getAiClassifyConfig: vi.fn(),
    saveAiClassifyConfig: vi.fn(),
    getVaultRoot: vi.fn(),
    setVaultRoot: vi.fn(),
    openVaultRoot: vi.fn(),
    listAssetsDetailed: vi.fn(),
    getAssetVersions: vi.fn(),
    restoreAssetVersion: vi.fn(),
  },
}));

const CONFIG: HubConfig = {
  hub: {
    version: '1.0',
    defaultSyncStrategy: 'hybrid',
    backupDir: '~/.assetplex/.backups',
    autoWatch: false,
    backupKeepCount: 10,
  },
  identity: {
    profileAutoLearn: true,
    learnSources: ['trae-cn', 'claude-code'],
    learnIntervalHours: 24,
    learnMaxFacts: 100,
  },
  tools: {},
  marketplace: {
    enabled: true,
    cacheTtlHours: 24,
    sources: [],
    cacheDir: '~/.assetplex/cache',
  },
};

function renderPage(): RenderResult {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  vi.mocked(api.getHubConfig).mockResolvedValue(CONFIG);
  vi.mocked(api.getAiClassifyConfig).mockResolvedValue({ baseUrl: '', model: '', hasApiKey: false, diagnosisDepth: 'quality' });
  vi.mocked(api.getVaultRoot).mockResolvedValue({
    root: 'C:\\Users\\demo\\.assetplex',
    source: 'pointer',
    envLocked: false,
    suggestedRoot: 'D:\\AssetPlex',
    onSystemDrive: true,
    isVault: true,
    exists: true,
    assetFileCount: 12,
    totalBytes: 2048,
  });
  vi.mocked(api.setVaultRoot).mockResolvedValue({
    ok: true,
    root: 'D:\\AssetPlex',
    previousRoot: 'C:\\Users\\demo\\.assetplex',
    copiedFiles: 12,
    adoptedExisting: false,
  });
});

describe('设置页版本号（I6）', () => {
  it('版本字段显示与 package.json 一致的 APP_VERSION，不取 API 的 config 值', async () => {
    renderPage();
    const versionField = await screen.findByLabelText('版本');
    expect(versionField).toHaveValue(APP_VERSION);
    // API 返回的是 "1.0"，界面不应显示它
    expect(versionField).not.toHaveValue('1.0');
  });
});

describe('设置页分发策略中文枚举（I6）', () => {
  it('默认分发策略显示中文「混合」而非内部值「hybrid」', async () => {
    renderPage();
    const select = await screen.findByLabelText('默认分发策略');
    expect(select).toHaveValue('hybrid');
    // 可见文本（selected option 的 text）是「混合」
    const selectedOption = (select as HTMLSelectElement).selectedOptions[0];
    expect(selectedOption?.textContent).toBe('混合');
  });

  it('页面全文不包含英文内部枚举词 hybrid/native-import/per-project', async () => {
    const { container } = renderPage();
    await screen.findByLabelText('默认分发策略');
    expect(container.textContent).not.toMatch(/\bhybrid\b/);
    expect(container.textContent).not.toMatch(/native-import/);
    expect(container.textContent).not.toMatch(/per-project/);
  });

  it('所有策略选项都是中文', async () => {
    renderPage();
    const select = await screen.findByLabelText('默认分发策略');
    const options = (select as HTMLSelectElement).options;
    const labels = Array.from(options).map((o) => o.textContent);
    expect(labels).toEqual(
      expect.arrayContaining(['原生导入', '符号链接', '复制', '混合', '按项目']),
    );
  });
});

describe('设置页学习来源中文化（K3 走查修复）', () => {
  it('默认值显示工具中文名，页面不直出 trae-cn 等内部标识', async () => {
    const { container } = renderPage();
    const input = await screen.findByLabelText('学习来源');
    expect(input).toHaveValue('TRAE 中国版、Claude Code');
    expect(container.textContent).not.toMatch(/trae-cn|claude-code/);
  });

  it('用户按中文名编辑后，保存时回写为工具 id', async () => {
    renderPage();
    const input = await screen.findByLabelText('学习来源');
    fireEvent.change(input, { target: { value: 'Claude Code、OpenAI Codex' } });
    fireEvent.click(screen.getByRole('button', { name: /保存配置/ }));
    await waitFor(() => expect(api.saveHubConfig).toHaveBeenCalled());
    const saved = vi.mocked(api.saveHubConfig).mock.calls[0][0];
    expect(saved.identity.learnSources).toEqual(['claude-code', 'codex']);
  });
});

describe('设置页资产库位置（add-vault-root-setting）', () => {
  it('展示当前资产库绝对路径与系统盘提示', async () => {
    renderPage();
    expect(await screen.findByText('C:\\Users\\demo\\.assetplex')).toBeInTheDocument();
    expect(screen.getByText('系统盘')).toBeInTheDocument();
    expect(screen.getByText(/当前位于 C 盘，建议迁移到非系统盘/)).toBeInTheDocument();
  });

  it('填写新位置后保存，带迁移标记调用接口', async () => {
    renderPage();
    const input = await screen.findByLabelText('新位置');
    fireEvent.change(input, { target: { value: 'D:\\AssetPlex' } });
    fireEvent.click(screen.getByRole('button', { name: /保存位置/ }));

    await waitFor(() => expect(api.setVaultRoot).toHaveBeenCalledWith({
      path: 'D:\\AssetPlex',
      migrate: true,
    }));
  });

  it('环境变量锁定时禁止修改', async () => {
    vi.mocked(api.getVaultRoot).mockResolvedValue({
      root: 'E:\\LockedVault',
      source: 'env',
      envLocked: true,
      suggestedRoot: 'E:\\LockedVault',
      onSystemDrive: false,
      isVault: true,
      exists: true,
      assetFileCount: 0,
      totalBytes: 0,
    });
    renderPage();
    const input = await screen.findByLabelText('新位置');
    expect(input).toBeDisabled();
    expect(screen.getByRole('button', { name: /保存位置/ })).toBeDisabled();
  });
});

describe('设置页锚点导航（refine-ux-p0-p2 T7，spec 05）', () => {
  it('六组导航齐备，点击后当前组高亮并滚动到对应区块', async () => {
    renderPage();
    await screen.findByRole('navigation', { name: '设置分组' });
    for (const label of ['模型', '资产箱目录', '分发行为', '版本与回退', '脚本与安全', '关于']) {
      expect(screen.getAllByRole('button', { name: label }).length).toBeGreaterThan(0);
    }
    for (const id of ['model', 'vault', 'distribution', 'version', 'security', 'about']) {
      expect(screen.getByTestId(`settings-section-${id}`)).toBeInTheDocument();
    }

    const target = screen.getAllByRole('button', { name: '分发行为' })[0];
    fireEvent.click(target);
    expect(target).toHaveAttribute('aria-current', 'true');
  });

  it('不再出现内部排期话术，脚本开关只描述现状', async () => {
    renderPage();
    await screen.findByTestId('settings-section-security');
    expect(screen.queryByText(/P2 生效/)).toBeNull();
    expect(screen.queryByText(/随 P2/)).toBeNull();
    expect(screen.queryByText(/暂无诊断通道/)).toBeNull();
  });

  it('版本回退资产可搜索：输入关键字只留匹配项，回车选中第一项', async () => {
    vi.mocked(api.listAssetsDetailed).mockResolvedValue({
      items: [
        {
          id: 'report-skill',
          name: 'report-skill',
          category: 'skill',
          hubPath: 'skills/report-skill/SKILL.md',
          source: 'manual',
          lastModifiedAt: '2026-12-01T00:00:00.000Z',
          size: 10,
          distributions: [],
          functionCategory: null,
          origin: 'vault',
          distribution: null,
          diagnosis: { state: 'ok', label: '正常', issueCount: 0 },
        },
        {
          id: 'meeting-notes',
          name: 'meeting-notes',
          category: 'skill',
          hubPath: 'skills/meeting-notes/SKILL.md',
          source: 'manual',
          lastModifiedAt: '2026-12-01T00:00:00.000Z',
          size: 10,
          distributions: [],
          functionCategory: null,
          origin: 'vault',
          distribution: null,
          diagnosis: { state: 'ok', label: '正常', issueCount: 0 },
        },
      ],
      total: 2,
    });
    vi.mocked(api.getAssetVersions).mockResolvedValue({
      hubRelativePath: 'skills/report-skill/SKILL.md',
      versions: [],
      retain: 5,
    });
    renderPage();

    const input = await screen.findByLabelText('选择资产');
    fireEvent.change(input, { target: { value: 'report' } });
    const listbox = await screen.findByRole('listbox', { name: '匹配的资产' });
    expect(within(listbox).getAllByRole('option')).toHaveLength(1);

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input).toHaveValue('report-skill');
    await waitFor(() =>
      expect(api.getAssetVersions).toHaveBeenCalledWith('skills/report-skill/SKILL.md'),
    );
  });
});

describe('设置页四个分区（redesign-asset-lifecycle T14，spec I1）', () => {
  it('模型配置 / 资产箱目录 / 版本与回退 / 脚本执行开关 四区齐备', async () => {
    renderPage();
    await screen.findByText('模型配置');
    for (const title of ['模型配置', '资产箱目录', '版本与回退', '脚本执行开关']) {
      expect(screen.getAllByText(title).length).toBeGreaterThan(0);
    }
  });

  it('模型配置再次明示不向外部上传资产内容', async () => {
    renderPage();
    const card = await screen.findByTestId('settings-ai-model');
    expect(within(card).getByText(/不向外部上传资产内容/)).toBeInTheDocument();
  });

  it('版本与回退（P2，T18）：提供资产选择器与真实回退入口，说明先留版、可再次回退', async () => {
    vi.mocked(api.listAssetsDetailed).mockResolvedValue({
      items: [],
      total: 0,
    });
    renderPage();
    const card = await screen.findByTestId('settings-version-rollback');
    // T18 落地：不再是「回退能力在 P2 提供」的占位文案，而是真实的资产选择器
    expect(within(card).getByLabelText('选择资产')).toBeInTheDocument();
    expect(within(card).getByText(/先存成一个新版本/)).toBeInTheDocument();
    expect(within(card).getByLabelText('版本')).toHaveValue(APP_VERSION);
    expect(within(card).getByLabelText('备份保留数')).toBeInTheDocument();
  });

  it('脚本执行开关默认关闭，切换后写本机偏好并只描述现状', async () => {
    renderPage();
    const toggle = await screen.findByRole('switch', { name: '脚本执行' });
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    expect(window.localStorage.getItem(SCRIPT_EXECUTION_KEY)).toBe('1');
    const card = screen.getByTestId('settings-script-execution');
    expect(within(card).getByText(/开关只保存在本机/)).toBeInTheDocument();
    expect(card.textContent).not.toMatch(/P1|P2/);
  });

  it('操作记录入口指向 /settings/activity，不再是独立一级页', async () => {
    renderPage();
    const link = await screen.findByRole('link', { name: /操作记录/ });
    expect(link).toHaveAttribute('href', '/settings/activity');
  });
});
