/**
 * 资产诊断页「四类对象」测试（redesign-asset-lifecycle T16，spec G2）
 *
 * 断言重点：
 * 1. 未点击「开始诊断」前零调用（不估预算、不诊断、不列技能）
 * 2. 四类分区渲染：整体一致性 / 身份 / 能力目录 / 技能，页面右上「开始诊断」
 * 3. 前三类整批诊断：估预算 → 发起 → 逐资产诊断 → 结果按分区回显
 * 4. 超过确认门槛先二次确认
 * 5. 技能走单条流程：搜索选择 → 诊断（复用 DiagnosisPanel）→ 分发入口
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

describe('Diagnosis 四类对象分区（spec G2）', () => {
  it('未点击「开始诊断」前零调用：不估预算、不诊断、不列技能、不读摘要', async () => {
    renderPage();
    await screen.findByRole('heading', { name: '资产诊断' });
    await waitFor(() => {
      expect(screen.getByTestId('section-overview')).toBeInTheDocument();
    });
    expect(api.estimateBatchDiagnosis).not.toHaveBeenCalled();
    expect(api.doctorDiagnose).not.toHaveBeenCalled();
    expect(api.doctorEstimate).not.toHaveBeenCalled();
    expect(api.listSkills).not.toHaveBeenCalled();
    expect(api.getDoctorSummary).not.toHaveBeenCalled();
  });

  it('四类分区渲染：整体一致性 / 身份 / 能力目录 / 技能，右上「开始诊断」按钮', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: '资产诊断' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '整体一致性' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '身份' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '能力目录' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '技能' })).toBeInTheDocument();
    expect(screen.getByTestId('start-diagnosis')).toHaveTextContent('开始诊断');
  });

  it('前三类整批诊断：估预算 → 发起 → 逐资产诊断 → 结果按分区回显', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: '资产诊断' });

    await user.click(screen.getByTestId('start-diagnosis'));
    expect(api.estimateBatchDiagnosis).toHaveBeenCalledWith({
      kinds: ['identity', 'rule', 'agent', 'command', 'memory'],
    });
    expect(await screen.findByText(/将调用 2 次/)).toBeInTheDocument();

    await user.click(screen.getByTestId('launch-batch'));
    await waitFor(() => {
      expect(api.doctorDiagnose).toHaveBeenCalledTimes(3);
    });
    expect(api.doctorDiagnose).toHaveBeenCalledWith({ kind: 'identity', hubRelativePath: 'identity/profile.md' });
    expect(api.doctorDiagnose).toHaveBeenCalledWith({ kind: 'rule', hubRelativePath: 'rules/lint-rule.md' });
    expect(api.doctorDiagnose).toHaveBeenCalledWith({ kind: 'memory', hubRelativePath: 'memory/pitfalls.md' });

    // 整体一致性：聚合结果（问题类型 → 资产）
    const overview = screen.getByTestId('section-overview');
    expect(await within(overview).findByTestId('batch-diagnosis-results')).toBeInTheDocument();
    expect(within(overview).getAllByText('在资产库中打开').length).toBe(3);

    // 身份分区只回显身份资产
    const identity = screen.getByTestId('section-identity');
    expect(within(identity).getByText('identity/profile.md')).toBeInTheDocument();
    expect(within(identity).queryByText('rules/lint-rule.md')).toBeNull();

    // 能力目录分区回显规则与记忆资产
    const catalog = screen.getByTestId('section-catalog');
    expect(within(catalog).getByText('rules/lint-rule.md')).toBeInTheDocument();
    expect(within(catalog).getByText('memory/pitfalls.md')).toBeInTheDocument();
    expect(within(catalog).queryByText('identity/profile.md')).toBeNull();
  });

  it('预估无资产时提示且不发起诊断', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'estimateBatchDiagnosis').mockResolvedValue(
      estimate({ totalAssets: 0, willCall: 0, targets: [] }),
    );
    renderPage();
    await screen.findByRole('heading', { name: '资产诊断' });

    await user.click(screen.getByTestId('start-diagnosis'));
    expect(await screen.findByText('当前没有可整批诊断的资产')).toBeInTheDocument();
    expect(screen.queryByTestId('launch-batch')).toBeNull();
    expect(api.doctorDiagnose).not.toHaveBeenCalled();
  });

  it('超过确认门槛先二次确认，确认后才逐资产诊断', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'estimateBatchDiagnosis').mockResolvedValue(
      estimate({ willCall: 60 }),
    );
    renderPage();
    await screen.findByRole('heading', { name: '资产诊断' });

    await user.click(screen.getByTestId('start-diagnosis'));
    await user.click(await screen.findByTestId('launch-batch'));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/预计调用模型 60 次/)).toBeInTheDocument();
    expect(api.doctorDiagnose).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: '确认发起' }));
    await waitFor(() => {
      expect(api.doctorDiagnose).toHaveBeenCalledTimes(3);
    });
  });

  it('技能走单条流程：搜索选择 → 出现单资产诊断面板，仍不自动诊断', async () => {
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
    vi.spyOn(api, 'getDoctorSummary').mockResolvedValue({
      ...summaryNever(),
      aiConfigured: true,
    });
    vi.spyOn(api, 'doctorDiagnose').mockResolvedValue({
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
      expect(api.doctorDiagnose).toHaveBeenCalledWith({ kind: 'skill', hubRelativePath: 'skills/demo-skill/SKILL.md' });
    });
    await user.click(await within(skillSection).findByRole('button', { name: '分发到工具' }));
    expect(await screen.findByText('分发选中 1 个技能')).toBeInTheDocument();
    expect(api.previewSkillDistribution).toHaveBeenCalledWith(['demo-skill']);
  });
});
