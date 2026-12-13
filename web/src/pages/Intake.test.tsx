/**
 * 资产收纳四步流测试（refine-intake-v2 T5，spec 01）
 *
 * 十一个 Scenario：进入即盘点 / 结果步三件套 / 多处维护 / 重名入口 /
 * 前进行动三支派 / 未决拦截弹窗 / 收纳步 / 完成步 / 上一步与步骤条 /
 * 资产名可读 / 读取失败。
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Intake from './Intake';
import { api } from '@/lib/api';
import type {
  DiscoveredItem,
  ImportResult,
  IntakeDecision,
  IntakeDisposition,
  OnboardingInsightCopy,
  OnboardingInsights,
  OnboardingStateResponse,
  OnboardingToolSummary,
  ScanWithInsights,
} from '@/types/api';

vi.mock('@/lib/api', () => ({
  api: {
    getOnboardingState: vi.fn(),
    scanToolsWithInsights: vi.fn(),
    executeImport: vi.fn(),
  },
}));

const TOOLS: OnboardingToolSummary[] = [
  { toolId: 'trae-cn', displayName: 'TRAE 中国版', installed: true, configDir: 'd:/demo/.trae-cn' },
  { toolId: 'workbuddy', displayName: 'WorkBuddy', installed: true, configDir: 'd:/demo/.workbuddy' },
  { toolId: 'qoder', displayName: 'Qoder', installed: false, configDir: 'd:/demo/.qoder' },
];

const DISPLAY: Record<string, string> = {
  'trae-cn': 'TRAE 中国版',
  workbuddy: 'WorkBuddy',
  qoder: 'Qoder',
};

function makeOnboardingState(): OnboardingStateResponse {
  return {
    hubRoot: 'd:/demo/hub',
    initialized: true,
    onboarded: true,
    autoEnter: false,
    assetCount: 0,
    lastOutcome: null,
    tools: TOOLS,
  };
}

function makeItem(over: Partial<DiscoveredItem> = {}): DiscoveredItem {
  return {
    absolutePath: 'd:/demo/.trae-cn/rules/demo-rule.md',
    relativePath: 'rules/demo-rule.md',
    size: 100,
    modified: '2026-10-01T00:00:00.000Z',
    category: 'rule',
    hubTargetPath: 'rules/demo-rule.md',
    conflict: 'none',
    tool: 'trae-cn',
    binary: false,
    ...over,
  };
}

function decisionFor(
  item: DiscoveredItem,
  disposition: IntakeDisposition,
  reason: string,
): IntakeDecision {
  return {
    tool: item.tool,
    hubTargetPath: item.hubTargetPath,
    absolutePath: item.absolutePath,
    category: item.category,
    disposition,
    reason,
  };
}

/** 按工具把条目聚成盘点结果；insights 缺省给空数组，测试按需覆盖 */
function scanWith(
  items: DiscoveredItem[],
  decisions: IntakeDecision[] = [],
  insights: Partial<OnboardingInsights> = {},
): ScanWithInsights {
  const byTool = new Map<string, DiscoveredItem[]>();
  for (const item of items) {
    const list = byTool.get(item.tool);
    if (list === undefined) byTool.set(item.tool, [item]);
    else list.push(item);
  }
  return {
    inventories: Array.from(byTool, ([tool, list]) => ({
      toolName: tool,
      displayName: DISPLAY[tool] ?? tool,
      installed: true,
      configDir: `d:/demo/.${tool}`,
      items: list,
    })),
    insights: {
      installedTools: Array.from(byTool.keys()),
      duplicateGroups: [],
      versionMismatchGroups: [],
      coverageGroups: [],
      intakeDecisions: decisions,
      ...insights,
    },
  };
}

function makeResult(over: Partial<ImportResult> = {}): ImportResult {
  return {
    success: true,
    created: 1,
    merged: 0,
    overwritten: 0,
    skipped: 0,
    errors: 0,
    items: [{ tool: 'trae-cn', hubTargetPath: 'rules/demo-rule.md', status: 'created' }],
    ...over,
  };
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolveFn) => {
    resolve = resolveFn;
  });
  return { promise, resolve };
}

function renderPage(): ReturnType<typeof render> {
  return render(
    <MemoryRouter initialEntries={['/intake']}>
      <Routes>
        <Route path="/intake" element={<Intake />} />
        <Route path="/assets" element={<div>资产库页</div>} />
        <Route path="/diagnosis" element={<div>诊断页</div>} />
        <Route path="/distribution" element={<div>分发页</div>} />
        <Route path="/settings" element={<div>设置页</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

/** 进入结果步：等自动盘点返回后点主按钮 */
async function enterResultStep(): Promise<void> {
  fireEvent.click(await screen.findByRole('button', { name: '查看盘点结果' }));
}

beforeEach(() => {
  vi.mocked(api.getOnboardingState).mockReset();
  vi.mocked(api.scanToolsWithInsights).mockReset();
  vi.mocked(api.executeImport).mockReset();
  vi.mocked(api.getOnboardingState).mockResolvedValue(makeOnboardingState());
  vi.mocked(api.executeImport).mockResolvedValue(makeResult());
});

describe('资产收纳 · 第 1 步 盘点（Scenario 1 / 11）', () => {
  it('进入页面即自动只读盘点，读取完成前不能继续', async () => {
    const run = deferred<ScanWithInsights>();
    vi.mocked(api.scanToolsWithInsights).mockReturnValue(run.promise);
    renderPage();

    await waitFor(() => expect(api.scanToolsWithInsights).toHaveBeenCalledTimes(1));
    expect(screen.getByText('第 1 步 · 盘点')).toBeDefined();
    expect(screen.getByText('正在读取本机工具')).toBeDefined();
    expect(screen.getByText('只读取各工具的配置目录，不改动任何文件。')).toBeDefined();
    expect(screen.getByText('读取完成后可继续')).toBeDefined();
    expect(screen.queryByRole('button', { name: '查看盘点结果' })).toBeNull();
    expect(screen.getAllByText('正在读取').length).toBeGreaterThan(0);
    expect(screen.getByText('未安装')).toBeDefined();

    run.resolve(scanWith([makeItem()]));

    expect(await screen.findByRole('button', { name: '查看盘点结果' })).toBeDefined();
    expect(screen.getByText('读取完成')).toBeDefined();
    expect(screen.getByTestId('scan-count-trae-cn').textContent).toContain('1');
    expect(screen.getByText('读取失败')).toBeDefined();
    expect(screen.getByTestId('scan-total').textContent).toMatch(/1\s*个资产/);
    expect(screen.getByTestId('scan-total').textContent).toContain('来自 1 个已安装工具');
  });

  it('读取失败：就地给出可读原因与重新盘点，不进入后续步骤', async () => {
    vi.mocked(api.scanToolsWithInsights).mockRejectedValue(new Error('磁盘不可读'));
    renderPage();

    expect(await screen.findByText('盘点失败：磁盘不可读')).toBeDefined();
    expect(screen.queryByRole('button', { name: '查看盘点结果' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '重新盘点' }));
    await waitFor(() => expect(api.scanToolsWithInsights).toHaveBeenCalledTimes(2));
  });
});

describe('资产收纳 · 第 2 步 结果（Scenario 2 / 3 / 4 / 10）', () => {
  it('开场三件套与固定六行资产构成，0 值也显示', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(
      scanWith([
        makeItem({ category: 'identity', hubTargetPath: 'identity/profile.md' }),
        makeItem({
          category: 'skill',
          relativePath: 'skills/a/SKILL.md',
          hubTargetPath: 'skills/a/SKILL.md',
        }),
        makeItem({
          category: 'skill',
          relativePath: 'skills/b/SKILL.md',
          hubTargetPath: 'skills/b/SKILL.md',
        }),
      ]),
    );
    renderPage();
    await enterResultStep();

    expect(
      await screen.findByRole('heading', { name: /盘点完成，你有\s*3\s*个资产/ }),
    ).toBeDefined();
    expect(
      screen.getByText('这些资产分布在 1 个工具里，此前没有任何一处能看到全貌。'),
    ).toBeDefined();

    const rows: Array<[string, string]> = [
      ['identity', '身份'],
      ['skill', '技能'],
      ['memory', '记忆'],
      ['mcp', 'MCP 工具'],
      ['agent', '子智能体'],
      ['other', '其他'],
    ];
    for (const [code, label] of rows) {
      expect(screen.getByTestId(`composition-${code}`).textContent).toContain(label);
    }
    expect(screen.getByTestId('composition-skill').textContent).toContain('2');
    expect(screen.getByTestId('composition-memory').textContent).toContain('0');
    expect(screen.getByTestId('composition-agent').textContent).toContain('0');

    // 只读清单：看得见这次到底收哪些，但不提供勾选
    fireEvent.click(screen.getByRole('button', { name: /查看这次要收进的 3 项/ }));
    expect(await screen.findByText('identity/profile.md')).toBeDefined();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('多处维护：一致组自动合并、差异组逐行给出、其余与已在箱内折叠', async () => {
    const differing = Array.from({ length: 5 }, (_, index) => `rules/dup-${index + 1}.md`);
    const items: DiscoveredItem[] = [];
    const decisions: IntakeDecision[] = [];
    for (const path of differing) {
      const a = makeItem({ hubTargetPath: path, relativePath: path, absolutePath: `d:/demo/.trae-cn/${path}` });
      const b = makeItem({
        tool: 'workbuddy',
        hubTargetPath: path,
        relativePath: path,
        absolutePath: `d:/demo/.workbuddy/${path}`,
      });
      items.push(a, b);
      decisions.push(decisionFor(a, 'name-conflict', '箱内已有同名版本'));
      decisions.push(decisionFor(b, 'name-conflict', '箱内已有同名版本'));
    }
    const sameA = makeItem({
      hubTargetPath: 'rules/same.md',
      relativePath: 'rules/same.md',
      absolutePath: 'd:/demo/.trae-cn/rules/same.md',
    });
    const sameB = makeItem({
      tool: 'workbuddy',
      hubTargetPath: 'rules/same.md',
      relativePath: 'rules/same.md',
      absolutePath: 'd:/demo/.workbuddy/rules/same.md',
    });
    items.push(sameA, sameB);
    decisions.push(decisionFor(sameA, 'name-conflict', '箱内已有同名版本'));
    decisions.push(decisionFor(sameB, 'name-conflict', '箱内已有同名版本'));

    const already = [
      makeItem({
        relativePath: 'rules/old-1.md',
        hubTargetPath: 'rules/old-1.md',
        conflict: 'exists',
      }),
      makeItem({
        tool: 'workbuddy',
        relativePath: 'rules/old-2.md',
        hubTargetPath: 'rules/old-2.md',
        conflict: 'exists',
      }),
    ];
    items.push(...already);
    decisions.push(decisionFor(already[0], 'already-in-vault', '箱内已有同名资产'));
    decisions.push(decisionFor(already[1], 'already-in-vault', '箱内已有同名资产'));

    const hash = (value: string): OnboardingInsightCopy => ({
      tool: 'trae-cn',
      path: 'd:/demo/.trae-cn/rules/same.md',
      size: 10,
      modified: '2026-10-01T00:00:00.000Z',
      contentHash: value,
    });

    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(
      scanWith(items, decisions, {
        duplicateGroups: [
          {
            category: 'rule',
            name: 'same',
            hubTargetPath: 'rules/same.md',
            tools: ['trae-cn', 'workbuddy'],
            distinctVersions: 1,
            comparedCopies: 2,
            copies: [hash('aaaaaa'), { ...hash('aaaaaa'), tool: 'workbuddy' }],
          },
        ],
        versionMismatchGroups: differing.map((path) => ({
          category: 'rule',
          name: path.slice(6),
          hubTargetPath: path,
          tools: ['trae-cn', 'workbuddy'],
          distinctVersions: 2,
          comparedCopies: 2,
        })),
        coverageGroups: [
          {
            category: 'mcp',
            name: 'mcp.json',
            hubTargetPath: 'mcp/mcp.json',
            tools: ['trae-cn'],
            distinctVersions: 1,
            comparedCopies: 1,
          },
        ],
      }),
    );
    renderPage();
    await enterResultStep();

    expect(await screen.findByText('同一份资产在多处维护')).toBeDefined();
    expect(screen.getByText('1 组内容一致，箱内已有一份，不重复写入')).toBeDefined();
    expect(screen.getByText('其余 1 组未展开，可在资产库中查看')).toBeDefined();
    expect(screen.getByText('2 项已在箱内（点击查看）')).toBeDefined();
    expect(screen.getAllByText('有差异 · 2 版').length).toBeGreaterThan(0);
    expect(screen.getByText('内容已分叉')).toBeDefined();
    expect(screen.getByText('仅部分工具')).toBeDefined();
  });

  it('重名组点开可决策，右上角待决定计数随决策收敛', async () => {
    const a = makeItem({
      category: 'skill',
      hubTargetPath: 'skills/sample/SKILL.md',
      relativePath: 'skills/sample/SKILL.md',
      absolutePath: 'd:/demo/.trae-cn/skills/sample/SKILL.md',
    });
    const b = makeItem({
      tool: 'workbuddy',
      category: 'skill',
      hubTargetPath: 'skills/sample/SKILL.md',
      relativePath: 'skills/sample/SKILL.md',
      absolutePath: 'd:/demo/.workbuddy/skills/sample/SKILL.md',
    });
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(
      scanWith([a, b], [
        decisionFor(a, 'name-conflict', '箱内已有同名版本'),
        decisionFor(b, 'name-conflict', '箱内已有同名版本'),
      ]),
    );
    renderPage();
    await enterResultStep();

    expect(await screen.findByText('1 组待你决定')).toBeDefined();
    expect(screen.queryByRole('button', { name: '保留 TRAE 中国版' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /查看详情/ }));
    fireEvent.click(await screen.findByRole('button', { name: '保留 TRAE 中国版' }));

    expect(screen.getByText(/已保留 TRAE 中国版/)).toBeDefined();
    expect(screen.queryByText('1 组待你决定')).toBeNull();
  });

  it('决定保留后，留下的版本进入待收进清单，可走到收纳步', async () => {
    const a = makeItem({
      category: 'skill',
      hubTargetPath: 'skills/sample/SKILL.md',
      relativePath: 'skills/sample/SKILL.md',
      absolutePath: 'd:/demo/.trae-cn/skills/sample/SKILL.md',
    });
    const b = makeItem({
      tool: 'workbuddy',
      category: 'skill',
      hubTargetPath: 'skills/sample/SKILL.md',
      relativePath: 'skills/sample/SKILL.md',
      absolutePath: 'd:/demo/.workbuddy/skills/sample/SKILL.md',
    });
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(
      scanWith([a, b], [
        decisionFor(a, 'name-conflict', '箱内已有同名版本'),
        decisionFor(b, 'name-conflict', '箱内已有同名版本'),
      ]),
    );
    renderPage();
    await enterResultStep();

    fireEvent.click(screen.getByRole('button', { name: /查看详情/ }));
    fireEvent.click(await screen.findByRole('button', { name: '保留 TRAE 中国版' }));

    fireEvent.click(await screen.findByRole('button', { name: '全部收进资产库 · 1 项' }));
    expect(await screen.findByTestId('intake-step-collect')).toBeDefined();
  });

  it('UUID 形态的记忆资产用可读名做标题，原名降为次要行', async () => {
    const a = makeItem({
      category: 'memory',
      hubTargetPath: 'memory/f89efbe1-7039-4090-a9f9-4f994a0c588c_memory.md',
      relativePath: 'memory/f89efbe1-7039-4090-a9f9-4f994a0c588c_memory.md',
      absolutePath: 'd:/demo/.trae-cn/memory/f89efbe1-7039-4090-a9f9-4f994a0c588c_memory.md',
    });
    const b = makeItem({
      tool: 'workbuddy',
      category: 'memory',
      hubTargetPath: 'memory/f89efbe1-7039-4090-a9f9-4f994a0c588c_memory.md',
      relativePath: 'memory/f89efbe1-7039-4090-a9f9-4f994a0c588c_memory.md',
      absolutePath: 'd:/demo/.workbuddy/memory/f89efbe1-7039-4090-a9f9-4f994a0c588c_memory.md',
    });
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(
      scanWith([a, b], [
        decisionFor(a, 'name-conflict', '箱内已有同名版本'),
        decisionFor(b, 'name-conflict', '箱内已有同名版本'),
      ]),
    );
    renderPage();
    await enterResultStep();

    expect(await screen.findByText('记忆 · TRAE 中国版 跨会话记忆')).toBeDefined();
    expect(
      screen.getAllByText('memory/f89efbe1-7039-4090-a9f9-4f994a0c588c_memory.md').length,
    ).toBeGreaterThan(0);
  });
});

describe('资产收纳 · 前进行动与拦截（Scenario 5 / 6）', () => {
  it('有可收进项：主按钮带真实数量，旁边留不收纳出口', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(
      scanWith([
        makeItem(),
        makeItem({
          relativePath: 'rules/demo-2.md',
          hubTargetPath: 'rules/demo-2.md',
          absolutePath: 'd:/demo/.trae-cn/rules/demo-2.md',
        }),
      ]),
    );
    renderPage();
    await enterResultStep();

    expect(
      await screen.findByRole('button', { name: '全部收进资产库 · 2 项' }),
    ).toBeDefined();
    expect(screen.getByText('已选 2 项待收进 · 0 组重名待决定')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '跳过，直接进入资产库' }));
    expect(await screen.findByText('资产库页')).toBeDefined();
  });

  it('无可收进但有未决重名：主按钮改为先处理，点击展开第一组', async () => {
    const a = makeItem({
      category: 'skill',
      hubTargetPath: 'skills/sample/SKILL.md',
      relativePath: 'skills/sample/SKILL.md',
      absolutePath: 'd:/demo/.trae-cn/skills/sample/SKILL.md',
    });
    const b = makeItem({
      tool: 'workbuddy',
      category: 'skill',
      hubTargetPath: 'skills/sample/SKILL.md',
      relativePath: 'skills/sample/SKILL.md',
      absolutePath: 'd:/demo/.workbuddy/skills/sample/SKILL.md',
    });
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(
      scanWith([a, b], [
        decisionFor(a, 'name-conflict', '箱内已有同名版本'),
        decisionFor(b, 'name-conflict', '箱内已有同名版本'),
      ]),
    );
    renderPage();
    await enterResultStep();

    const primary = await screen.findByRole('button', { name: '先处理 1 组重名' });
    expect(screen.getByText('没有可收进的新资产 · 1 组重名待决定')).toBeDefined();
    fireEvent.click(primary);
    // 提醒走弹窗，不塞在按钮上
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('还有 1 组重名没决定');
    expect(dialog.textContent).toContain('本次没有可收进的新资产');
    fireEvent.click(screen.getByRole('button', { name: '去处理第 1 组' }));

    expect(await screen.findByRole('button', { name: '保留 WorkBuddy 版' })).toBeDefined();
    // 点了必须给出可见反馈，否则用户会以为按钮没反应
    expect(screen.getByText(/已定位到「.*」，请在下方决定/)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '保留 TRAE 中国版' }));
    expect(screen.queryByText(/已定位到「.*」，请在下方决定/)).toBeNull();
  });

  it('全都已在箱内：主按钮退回重新盘点，不留死路', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(
      scanWith([makeItem({ conflict: 'exists', existingSize: 100 })]),
    );
    renderPage();
    await enterResultStep();

    const primary = await screen.findByRole('button', { name: '重新盘点' });
    expect(screen.getByText('没有需要你决定的新资产')).toBeDefined();
    fireEvent.click(primary);
    await waitFor(() => expect(api.scanToolsWithInsights).toHaveBeenCalledTimes(2));
  });

  it('未决重名点收进必弹确认，三个动作都可走通', async () => {
    const a = makeItem({
      category: 'skill',
      hubTargetPath: 'skills/sample/SKILL.md',
      relativePath: 'skills/sample/SKILL.md',
      absolutePath: 'd:/demo/.trae-cn/skills/sample/SKILL.md',
    });
    const b = makeItem({
      tool: 'workbuddy',
      category: 'skill',
      hubTargetPath: 'skills/sample/SKILL.md',
      relativePath: 'skills/sample/SKILL.md',
      absolutePath: 'd:/demo/.workbuddy/skills/sample/SKILL.md',
    });
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(
      scanWith([makeItem(), a, b], [
        decisionFor(makeItem(), 'new', '箱内没有同名资产'),
        decisionFor(a, 'name-conflict', '箱内已有同名版本'),
        decisionFor(b, 'name-conflict', '箱内已有同名版本'),
      ]),
    );
    renderPage();
    await enterResultStep();

    fireEvent.click(await screen.findByRole('button', { name: '全部收进资产库 · 1 项' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('还有 1 组重名没决定');
    expect(dialog.textContent).toContain('这几组这次会跳过，资产箱里的同名文件保持不动');

    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '全部收进资产库 · 1 项' }));
    fireEvent.click(await screen.findByRole('button', { name: '回去先处理' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByRole('button', { name: '保留 TRAE 中国版' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '全部收进资产库 · 1 项' }));
    fireEvent.click(await screen.findByRole('button', { name: '跳过这些，继续收进' }));

    expect(await screen.findByText('因未决重名跳过 1 组')).toBeDefined();
    expect(api.executeImport).not.toHaveBeenCalled();
  });
});

describe('资产收纳 · 第 3 步 收纳与第 4 步 完成（Scenario 7 / 8）', () => {
  it('收纳步：单一主行动 + 三条保证 + 四格真实计数 + 只重试失败项', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(
      scanWith([
        makeItem(),
        makeItem({
          relativePath: 'rules/fail.md',
          hubTargetPath: 'rules/fail.md',
          absolutePath: 'd:/demo/.trae-cn/rules/fail.md',
        }),
      ]),
    );
    vi.mocked(api.executeImport).mockResolvedValueOnce({
      success: false,
      created: 1,
      merged: 0,
      overwritten: 0,
      skipped: 0,
      errors: 1,
      items: [
        { tool: 'trae-cn', hubTargetPath: 'rules/demo-rule.md', status: 'created' },
        {
          tool: 'trae-cn',
          hubTargetPath: 'rules/fail.md',
          status: 'error',
          message: '权限不足',
        },
      ],
    });
    vi.mocked(api.executeImport).mockResolvedValueOnce({
      success: true,
      created: 1,
      merged: 0,
      overwritten: 0,
      skipped: 0,
      errors: 0,
      items: [{ tool: 'trae-cn', hubTargetPath: 'rules/fail.md', status: 'created' }],
    });

    renderPage();
    await enterResultStep();
    fireEvent.click(await screen.findByRole('button', { name: '全部收进资产库 · 2 项' }));

    expect(await screen.findByText('项待写入')).toBeDefined();
    expect(
      screen.getByText('不只是收纳，也是迁移的起点：换工具、换电脑，搬这一份就够。'),
    ).toBeDefined();
    expect(screen.getByText('原文件保持不动')).toBeDefined();
    expect(screen.getByText('同名内容跳过')).toBeDefined();
    expect(screen.getByText('随时可撤销')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '全部收进' }));
    await waitFor(() => expect(api.executeImport).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.executeImport).mock.calls[0][0]).toHaveLength(2);

    expect(await screen.findByText('权限不足')).toBeDefined();
    expect(screen.getByText('新增')).toBeDefined();
    expect(screen.getByText('合并')).toBeDefined();
    expect(screen.getByText('跳过')).toBeDefined();
    expect(screen.getByText('失败')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '只重试失败项' }));
    await waitFor(() => expect(api.executeImport).toHaveBeenCalledTimes(2));
    expect(vi.mocked(api.executeImport).mock.calls[1][0]).toHaveLength(1);
  });

  it('完成步：四格统计 + 三个实心出口 + 回退文字链', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(
      scanWith([
        makeItem(),
        makeItem({
          relativePath: 'rules/old.md',
          hubTargetPath: 'rules/old.md',
          conflict: 'exists',
        }),
      ]),
    );
    renderPage();
    await enterResultStep();
    fireEvent.click(await screen.findByRole('button', { name: '全部收进资产库 · 1 项' }));
    fireEvent.click(await screen.findByRole('button', { name: '全部收进' }));
    await waitFor(() => expect(api.executeImport).toHaveBeenCalledTimes(1));

    fireEvent.click(await screen.findByRole('button', { name: '看结果' }));

    expect(await screen.findByRole('heading', { name: '收进完成' })).toBeDefined();
    expect(
      screen.getByText('这些资产从今天起归你一个人管。以后装新工具，来这里分发一次就够。'),
    ).toBeDefined();
    expect(screen.getByText('本次新收进')).toBeDefined();
    expect(screen.getByText('重名已合并')).toBeDefined();
    expect(screen.getByText('重名留待以后')).toBeDefined();
    expect(screen.getByText('资产箱总数')).toBeDefined();
    expect(screen.getAllByRole('button', { name: '去查看资产' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: '去诊断资产' })).toBeDefined();
    expect(screen.getByRole('button', { name: '去分发资产' })).toBeDefined();
    expect(screen.getByRole('button', { name: '回退本次写入' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '去诊断资产' }));
    expect(await screen.findByText('诊断页')).toBeDefined();
  });
});

describe('资产收纳 · 定稿原型对齐（步骤条 / 折叠区定位 / 弹窗组名）', () => {
  /** 造 N 组内容分叉的重名：每组两个工具各一版 */
  function conflictPairs(paths: string[]): {
    items: DiscoveredItem[];
    decisions: IntakeDecision[];
  } {
    const items: DiscoveredItem[] = [];
    const decisions: IntakeDecision[] = [];
    for (const path of paths) {
      const a = makeItem({
        hubTargetPath: path,
        relativePath: path,
        absolutePath: `d:/demo/.trae-cn/${path}`,
      });
      const b = makeItem({
        tool: 'workbuddy',
        hubTargetPath: path,
        relativePath: path,
        absolutePath: `d:/demo/.workbuddy/${path}`,
      });
      items.push(a, b);
      decisions.push(decisionFor(a, 'name-conflict', '箱内已有同名版本'));
      decisions.push(decisionFor(b, 'name-conflict', '箱内已有同名版本'));
    }
    return { items, decisions };
  }

  it('走到完成步后从步骤条回看第 3 步，再点第 4 步能回到完成，不是死按钮', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(scanWith([makeItem()]));
    renderPage();
    await enterResultStep();
    fireEvent.click(await screen.findByRole('button', { name: '全部收进资产库 · 1 项' }));
    fireEvent.click(await screen.findByRole('button', { name: '全部收进' }));
    await waitFor(() => expect(api.executeImport).toHaveBeenCalledTimes(1));
    fireEvent.click(await screen.findByRole('button', { name: '看结果' }));
    expect(await screen.findByTestId('intake-step-done')).toBeDefined();

    fireEvent.click(screen.getByTestId('step-3'));
    expect(await screen.findByTestId('intake-step-collect')).toBeDefined();
    expect(screen.getByTestId('step-4')).not.toBeDisabled();

    fireEvent.click(screen.getByTestId('step-4'));
    expect(await screen.findByTestId('intake-step-done')).toBeDefined();
  });

  it('未决组排在折叠区时，去处理第 1 组仍能展开并定位到该组', async () => {
    const paths = Array.from({ length: 5 }, (_, index) => `rules/dup-${index + 1}.md`);
    const { items, decisions } = conflictPairs(paths);
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(scanWith(items, decisions));
    renderPage();
    await enterResultStep();

    // 逐组跳过前 4 组，只剩排在第 5 位（默认折叠区）的那组
    for (const path of paths.slice(0, 4)) {
      const row = document.getElementById(`intake-group-${path}`);
      expect(row).not.toBeNull();
      fireEvent.click(within(row as HTMLElement).getByRole('button', { name: '查看详情' }));
      fireEvent.click(await screen.findByRole('button', { name: '跳过这组' }));
    }

    fireEvent.click(await screen.findByRole('button', { name: '先处理 1 组重名' }));
    fireEvent.click(await screen.findByRole('button', { name: '去处理第 1 组' }));

    // 折叠区的目标组必须真的渲染出决策台，而不是只更新一句状态
    expect(await screen.findByTestId('conflict-decision-rules/dup-5.md')).toBeDefined();
    expect(screen.getByText('已定位到「dup-5.md」，请在下方决定')).toBeDefined();
  });

  it('弹窗超过 5 组时折叠为「另有 N 组」', async () => {
    const paths = Array.from({ length: 6 }, (_, index) => `rules/dup-${index + 1}.md`);
    const { items, decisions } = conflictPairs(paths);
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(scanWith(items, decisions));
    renderPage();
    await enterResultStep();

    fireEvent.click(await screen.findByRole('button', { name: '先处理 6 组重名' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('还有 6 组重名没决定');
    expect(dialog.textContent).toContain('另有 1 组');
    expect(dialog.textContent).toContain('dup-1.md');
  });

  it('弹窗组名带扩展名；UUID 记忆组附带原始文件名以便区分', async () => {
    const paths = [
      'identity/profile.md',
      'memory/f89efbe1-7039-4090-a9f9-4f994a0c588c_memory.md',
      'memory/f89efbe1-7039-4090-a9f9-4f994a0c588c_memory.md.bak',
    ];
    const { items, decisions } = conflictPairs(paths);
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(scanWith(items, decisions));
    renderPage();
    await enterResultStep();

    fireEvent.click(await screen.findByRole('button', { name: '先处理 3 组重名' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('profile.md');
    expect(dialog.textContent).toContain('f89efbe1-7039-4090-a9f9-4f994a0c588c_memory.md');
    expect(dialog.textContent).toContain('f89efbe1-7039-4090-a9f9-4f994a0c588c_memory.md.bak');
  });

  it('无可收进项时提醒框可一键全部跳过，并落到可退出的空收纳步', async () => {
    const { items, decisions } = conflictPairs(['rules/dup-1.md']);
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(scanWith(items, decisions));
    renderPage();
    await enterResultStep();

    fireEvent.click(await screen.findByRole('button', { name: '先处理 1 组重名' }));
    expect(screen.getByRole('dialog').textContent).toContain('跳过这些，继续收进');
    fireEvent.click(screen.getByRole('button', { name: '跳过这些，继续收进' }));

    expect(await screen.findByTestId('intake-step-collect')).toBeDefined();
    expect(screen.getByText('没有可收进的新资产')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: '去查看资产' }));
    expect(await screen.findByText('资产库页')).toBeDefined();
  });

  it('结果页支持一键全部跳过所有未决组，并可重新决定', async () => {
    const { items, decisions } = conflictPairs(['rules/dup-1.md', 'rules/dup-2.md']);
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(scanWith(items, decisions));
    renderPage();
    await enterResultStep();

    fireEvent.click(await screen.findByRole('button', { name: '全部跳过' }));
    expect(await screen.findByText('已跳过 2 组，可重新决定')).toBeDefined();
    expect(screen.getAllByText('本次跳过')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: '重新决定全部跳过的组' }));
    expect(await screen.findByRole('button', { name: '先处理 2 组重名' })).toBeDefined();
    expect(screen.queryByText('本次跳过')).toBeNull();
  });
});

describe('资产收纳 · 步骤回看（Scenario 9）', () => {
  it('上一步回到紧邻上游，第 1 步没有上一步', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(scanWith([makeItem()]));
    renderPage();
    await enterResultStep();

    expect(screen.queryByRole('button', { name: '上一步' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: '上一步' }));

    expect(await screen.findByText('正在读取本机工具')).toBeDefined();
    expect(screen.queryByRole('button', { name: '上一步' })).toBeNull();
    expect(screen.getByRole('button', { name: '查看盘点结果' })).toBeDefined();
  });

  it('未到达的步骤在步骤条上禁用，点击无响应（原型 lock 态）', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(scanWith([makeItem()]));
    renderPage();
    await screen.findByRole('button', { name: '查看盘点结果' });

    // 首屏（第 1 步）：后面三步都还没走到，禁用且点击不进入
    expect(screen.getByTestId('step-2')).toBeDisabled();
    expect(screen.getByTestId('step-3')).toBeDisabled();
    expect(screen.getByTestId('step-4')).toBeDisabled();
    fireEvent.click(screen.getByTestId('step-2'));
    expect(screen.getByText('正在读取本机工具')).toBeDefined();

    // 结果步（第 2 步）：收纳与完成仍不可直达
    await enterResultStep();
    expect(screen.getByTestId('step-3')).toBeDisabled();
    expect(screen.getByTestId('step-4')).toBeDisabled();
    fireEvent.click(screen.getByTestId('step-3'));
    expect(screen.queryByTestId('intake-step-collect')).toBeNull();
    expect(screen.getByTestId('intake-step-result')).toBeDefined();
  });

  it('走过的步骤仍可点，回退后步骤条还能前进（原型 maxReached 语义）', async () => {
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(scanWith([makeItem()]));
    renderPage();
    await enterResultStep();

    fireEvent.click(screen.getByTestId('step-1'));
    expect(await screen.findByText('正在读取本机工具')).toBeDefined();
    expect(screen.getByTestId('step-2')).not.toBeDisabled();

    fireEvent.click(screen.getByTestId('step-2'));
    expect(screen.getByTestId('intake-step-result')).toBeDefined();
  });

  it('写入进行中上一步禁用', async () => {
    const run = deferred<ImportResult>();
    vi.mocked(api.scanToolsWithInsights).mockResolvedValue(scanWith([makeItem()]));
    vi.mocked(api.executeImport).mockReturnValue(run.promise);
    renderPage();
    await enterResultStep();
    fireEvent.click(await screen.findByRole('button', { name: '全部收进资产库 · 1 项' }));
    fireEvent.click(await screen.findByRole('button', { name: '全部收进' }));

    const back = screen.getByRole('button', { name: '上一步' });
    expect(back).toBeDisabled();
    expect(screen.getByText('写入进行中，请稍候')).toBeDefined();

    run.resolve(makeResult());
    await waitFor(() => expect(screen.getByRole('button', { name: '看结果' })).toBeDefined());
  });
});
