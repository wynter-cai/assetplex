/**
 * 资产诊断页测试（refine-ux-p0-p2 T5，spec 03）
 *
 * 断言重点：
 * 1. 未点击「开始诊断」前零调用，且页面只有一个主按钮
 * 2. 一个按钮跑完全部整批对象，结果只出现一次，按严重度排序
 * 3. 工程话术不在主文案，预算细节收进「本次诊断详情」
 * 4. 超门槛弹一次确认；失败可只重试失败项；问题可忽略
 * 5. 技能仍走单条流程
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Diagnosis from './Diagnosis';
import { api } from '@/lib/api';
import type {
  BatchDiagnoseEstimate,
  DiagnosisReport,
  DoctorSummaryResponse,
  SkillDistributionPreview,
  SkillInfo,
} from '@/types/api';

// ---------- 夹具 ----------

function skillInfo(partial: Partial<SkillInfo> & { id: string; name: string }): SkillInfo {
  return {
    description: '演示技能',
    functionCategory: 'other',
    provenance: 'self',
    inLibrary: true,
    tool: 'hub',
    path: `/hub/skills/${partial.id}/SKILL.md`,
    version: '',
    functionSource: 'keyword',
    variants: 0,
    ...partial,
  };
}

const librarySkill = skillInfo({ id: 'demo-skill', name: 'demo-skill' });

function reportFor(kind: DiagnosisReport['kind'], hubRelativePath: string): DiagnosisReport {
  return {
    kind,
    hubRelativePath,
    overall: 'needs-attention',
    findings: [
      {
        id: `${kind}:r1`,
        ruleId: 'DEMO-001',
        severity: 'medium',
        confidence: 'high',
        source: 'rule',
        title: '缺少描述字段',
        finding: 'frontmatter 缺 description',
        impact: '检索与装配视图无法展示说明',
        suggestion: '补充一句 description',
        evidence: [],
        insufficientEvidence: false,
        fixable: true,
        ignored: false,
      },
    ],
    issues: [],
    criteriaUsed: [],
    criteriaSkipped: 0,
    cached: false,
    mechanicalOnly: true,
    model: '',
    generatedAt: '2026-12-01T00:00:00.000Z',
  };
}

function estimate(partial: Partial<BatchDiagnoseEstimate> = {}): BatchDiagnoseEstimate {
  return {
    totalAssets: 3,
    cacheHits: 0,
    willCall: 2,
    semanticSkipped: 0,
    unDiagnosable: [],
    ruleCoverage: [],
    rulesVersion: '2026.11.0',
    targets: [
      { kind: 'identity', hubRelativePath: 'identity/profile.md' },
      { kind: 'rule', hubRelativePath: 'rules/lint-rule.md' },
      { kind: 'memory', hubRelativePath: 'memory/pitfalls.md' },
    ],
    limits: { maxAssets: 200, confirmAboveCalls: 50, hardMaxCalls: 200 },
    estimatedAt: '2026-12-01T00:00:00.000Z',
    ...partial,
  };
}

function summaryNever(): DoctorSummaryResponse {
  return {
    kind: 'skill',
    hubRelativePath: 'skills/demo-skill/SKILL.md',
    available: true,
    state: 'never',
    lastRun: null,
    staleReasons: [],
    aiConfigured: false,
    willCallModel: false,
  };
}

function distributionPreview(): SkillDistributionPreview {
  return {
    token: 'demo-token',
    generatedAt: '2026-12-01T00:00:00.000Z',
    expiresAt: '2026-12-01T01:00:00.000Z',
    skills: [{ id: 'demo-skill', name: 'demo-skill', hubRelativePath: 'skills/demo-skill/SKILL.md' }],
    ineligible: [],
    tools: [],
    totals: { tools: 0, files: 0, created: 0, overwritten: 0, unchanged: 0, conflicts: 0 },
    backup: { policy: 'swap', note: '' },
  };
}

// ---------- 渲染 ----------

function renderPage(): ReturnType<typeof render> {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/diagnosis']}>
        <Diagnosis />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(api, 'estimateBatchDiagnosis').mockResolvedValue(estimate());
  vi.spyOn(api, 'doctorEstimate').mockResolvedValue({
    category: 'identity',
    total: 0,
    cacheHits: 0,
    willCall: 0,
  });
  vi.spyOn(api, 'doctorDiagnose').mockImplementation(({ kind, hubRelativePath }) =>
    Promise.resolve(reportFor(kind, hubRelativePath)),
  );
  vi.spyOn(api, 'ignoreDiagnosisFinding').mockResolvedValue({
    ignored: {
      ruleId: 'DEMO-001',
      hubRelativePath: 'identity/profile.md',
      contentHash: 'demo-hash',
      ignoredAt: '2026-12-01T00:00:00.000Z',
    },
    remainingForRule: 0,
  });
  vi.spyOn(api, 'listSkills').mockResolvedValue({
    total: 1,
    items: [librarySkill],
    countByFunction: {
      coding: 0, writing: 0, browser: 0, data: 0, devops: 0,
      'ai-integration': 0, design: 0, research: 0, other: 1,
    },
    countByProvenance: { self: 1, marketplace: 0, plugin: 0, builtin: 0 },
    countByStatus: { in: 1, out: 0 },
    countByScope: { asset: 1, workspace: 0, environment: 0 },
  });
  vi.spyOn(api, 'getHubHealth').mockResolvedValue({
    hubRoot: '/hub',
    hubExists: true,
    hubTomlExists: true,
    fileCountByCategory: {},
    totalFiles: 1,
  });
  vi.spyOn(api, 'getDoctorSummary').mockResolvedValue(summaryNever());
  vi.spyOn(api, 'previewSkillDistribution').mockResolvedValue(distributionPreview());
});

// ---------- 测试 ----------

describe('Diagnosis 一次跑全（spec 03）', () => {
  it('未点击前零调用，页面只有一个主按钮「开始诊断」', async () => {
    renderPage();
    await screen.findByRole('heading', { name: '资产诊断' });

    expect(screen.getByTestId('start-diagnosis')).toHaveTextContent('开始诊断');
    expect(screen.queryByTestId('launch-batch')).toBeNull();
    expect(api.estimateBatchDiagnosis).not.toHaveBeenCalled();
    expect(api.doctorDiagnose).not.toHaveBeenCalled();
    expect(api.listSkills).not.toHaveBeenCalled();
  });

  it('一个按钮跑完全部整批对象，结果只出现一次并按严重度排序', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: '资产诊断' });

    await user.click(screen.getByTestId('start-diagnosis'));
    expect(api.estimateBatchDiagnosis).toHaveBeenCalledWith({
      kinds: ['identity', 'rule', 'agent', 'command', 'memory'],
    });

    await waitFor(() => expect(api.doctorDiagnose).toHaveBeenCalledTimes(3));
    expect(await screen.findByTestId('diagnosis-results')).toBeInTheDocument();
    expect(screen.getByText('检查了 3 类')).toBeInTheDocument();
    expect(screen.getByText('完成 3 / 共 3 个资产')).toBeInTheDocument();
    expect(screen.getByText('0 严重 · 3 建议')).toBeInTheDocument();
    expect(screen.getByText(/诊断完成：3 类检查，3 个问题/)).toBeInTheDocument();
    expect(screen.getAllByText('缺少描述字段')).toHaveLength(3);
    expect(screen.getAllByText(/不改会怎样：/)).toHaveLength(3);
    expect(screen.getAllByRole('link', { name: '去修复' })).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: '忽略' })).toHaveLength(3);

    // 分区容器与重复展示已删除
    expect(screen.queryByTestId('section-overview')).toBeNull();
    expect(screen.queryByTestId('section-identity')).toBeNull();
    expect(screen.queryByTestId('section-catalog')).toBeNull();
    expect(screen.queryByText(/问题汇总/)).toBeNull();
    expect(screen.queryByText(/按问题类型查看/)).toBeNull();
    expect(screen.queryByText(/结果在本区展示/)).toBeNull();
    expect(screen.queryByText(/暂无诊断通道/)).toBeNull();
  });

  it('预算与规则集细节收进「本次诊断详情」，不作为主文案', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: '资产诊断' });
    await user.click(screen.getByTestId('start-diagnosis'));
    await screen.findByTestId('diagnosis-results');

    const detail = screen.getByText(/将调用 2 次/);
    expect(detail.closest('details')).not.toBeNull();
    expect(screen.getByText('本次诊断详情')).toBeInTheDocument();
  });

  it('预估无资产时提示且不发起诊断', async () => {
    const user = userEvent.setup();
    vi.mocked(api.estimateBatchDiagnosis).mockResolvedValue(
      estimate({ totalAssets: 0, willCall: 0, targets: [] }),
    );
    renderPage();
    await screen.findByRole('heading', { name: '资产诊断' });

    await user.click(screen.getByTestId('start-diagnosis'));
    expect(await screen.findByText('当前没有可整批诊断的资产')).toBeInTheDocument();
    expect(api.doctorDiagnose).not.toHaveBeenCalled();
  });

  it('超过确认门槛自动弹一次确认，确认后一次跑完', async () => {
    const user = userEvent.setup();
    vi.mocked(api.estimateBatchDiagnosis).mockResolvedValue(estimate({ willCall: 60 }));
    renderPage();
    await screen.findByRole('heading', { name: '资产诊断' });

    await user.click(screen.getByTestId('start-diagnosis'));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/这轮检查需要 60 次模型调用/)).toBeInTheDocument();
    expect(api.doctorDiagnose).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: '确认发起' }));
    await waitFor(() => expect(api.doctorDiagnose).toHaveBeenCalledTimes(3));
  });

  it('部分失败时显示失败数，可只重试失败项', async () => {
    const user = userEvent.setup();
    let failedOnce = false;
    vi.mocked(api.doctorDiagnose).mockImplementation(({ kind, hubRelativePath }) => {
      if (hubRelativePath === 'rules/lint-rule.md' && !failedOnce) {
        failedOnce = true;
        return Promise.reject(new Error('超时'));
      }
      return Promise.resolve(reportFor(kind, hubRelativePath));
    });
    renderPage();
    await screen.findByRole('heading', { name: '资产诊断' });

    await user.click(screen.getByTestId('start-diagnosis'));
    expect(await screen.findByText(/失败 1/)).toBeInTheDocument();
    expect(screen.getByText(/超时/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '重试失败的 1 项' }));
    await waitFor(() => expect(api.doctorDiagnose).toHaveBeenCalledTimes(4));
    await waitFor(() => {
      expect(screen.getByText('完成 3 / 共 3 个资产')).toBeInTheDocument();
    });
    expect(screen.queryByText(/失败 1/)).toBeNull();
  });

  it('忽略一条问题后从列表移除并调用忽略接口', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: '资产诊断' });

    await user.click(screen.getByTestId('start-diagnosis'));
    await screen.findByTestId('diagnosis-results');
    expect(screen.getAllByRole('button', { name: '忽略' })).toHaveLength(3);

    await user.click(screen.getAllByRole('button', { name: '忽略' })[0]);
    await waitFor(() => expect(api.ignoreDiagnosisFinding).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: '忽略' })).toHaveLength(2);
    });
  });
});

describe('Diagnosis 技能单条流程', () => {
  it('搜索选择 → 出现单资产诊断面板，仍不自动诊断', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: '资产诊断' });

    await user.type(screen.getByLabelText('搜索技能'), 'demo');
    await waitFor(() => {
      expect(api.listSkills).toHaveBeenCalledWith({ scope: 'asset', search: 'demo' });
    });

    await user.click(await screen.findByRole('button', { name: 'demo-skill' }));

    const skillSection = screen.getByTestId('section-skill');
    const panel = await within(skillSection).findByRole('region', { name: '诊断摘要' });
    expect(within(panel).getByRole('button', { name: '开始诊断' })).toBeInTheDocument();
    expect(api.getDoctorSummary).toHaveBeenCalled();
    expect(api.doctorDiagnose).not.toHaveBeenCalled();
  });

  it('技能诊断通过后提供分发入口，打开分发对话框', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getDoctorSummary).mockResolvedValue({
      ...summaryNever(),
      aiConfigured: true,
    });
    vi.mocked(api.doctorDiagnose).mockResolvedValue({
      ...reportFor('skill', 'skills/demo-skill/SKILL.md'),
      overall: 'healthy',
      findings: [],
      mechanicalOnly: false,
      model: 'demo-model',
    });
    renderPage();
    await screen.findByRole('heading', { name: '资产诊断' });

    await user.type(screen.getByLabelText('搜索技能'), 'demo');
    await user.click(await screen.findByRole('button', { name: 'demo-skill' }));
    const skillSection = screen.getByTestId('section-skill');
    const panel = await within(skillSection).findByRole('region', { name: '诊断摘要' });
    await user.click(within(panel).getByRole('button', { name: '开始诊断' }));

    await waitFor(() => {
      expect(api.doctorDiagnose).toHaveBeenCalledWith({
        kind: 'skill',
        hubRelativePath: 'skills/demo-skill/SKILL.md',
      });
    });
    await user.click(await within(skillSection).findByRole('button', { name: '分发到工具' }));
    expect(await screen.findByText('分发选中 1 个技能')).toBeInTheDocument();
    expect(api.previewSkillDistribution).toHaveBeenCalledWith(['demo-skill']);
  });
});
