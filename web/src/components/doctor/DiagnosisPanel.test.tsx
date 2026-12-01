/**
 * DiagnosisPanel 组件测试（add-asset-doctor E6）
 *
 * spec: specs/asset-diagnosis.spec.md Scenario 1/2/4/5(披露)/7/8 的 UI 面。
 * mock api.doctorDiagnose / api.getHubHealth；按钮触发、报告渲染、降级与失败隔离展示。
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DiagnosisPanel } from './DiagnosisPanel';
import { toHubRelative } from '@/lib/hub-path';
import { api } from '@/lib/api';
import type { DiagnosisReport } from '@/types/api';

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return {
    api: {
      ...actual.api,
      getHubHealth: vi.fn(),
      getDoctorSummary: vi.fn(),
      doctorDiagnose: vi.fn(),
      ignoreDiagnosisFinding: vi.fn(),
    },
  };
});

function baseReport(overrides: Partial<DiagnosisReport> = {}): DiagnosisReport {
  return {
    kind: 'skill',
    hubRelativePath: 'skills/demo-skill/SKILL.md',
    overall: 'needs-attention',
    issues: [
      {
        severity: 'high',
        criterion: 'mechanical:description-empty',
        finding: 'description 为空',
        suggestion: '补一句触发描述',
        fixable: true,
      },
      {
        severity: 'medium',
        criterion: 'token-economy',
        finding: '正文重复通用知识',
        suggestion: '删除基础概念段',
        fixable: true,
      },
    ],
    criteriaUsed: ['token-economy'],
    criteriaSkipped: 0,
    cached: false,
    mechanicalOnly: false,
    model: 'demo-model',
    generatedAt: '2026-10-18T00:00:00.000Z',
    ...overrides,
  };
}

function renderPanel(hubRelativePath = 'skills/demo-skill/SKILL.md'): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <DiagnosisPanel kind="skill" hubRelativePath={hubRelativePath} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.mocked(api.getHubHealth).mockResolvedValue({
    hubRoot: 'C:/hub',
    hubExists: true,
    hubTomlExists: true,
    fileCountByCategory: {},
    totalFiles: 0,
  });
  vi.mocked(api.getDoctorSummary).mockResolvedValue({
    kind: 'skill',
    hubRelativePath: 'skills/demo-skill/SKILL.md',
    available: true,
    state: 'never',
    lastRun: null,
    staleReasons: [],
    aiConfigured: true,
    willCallModel: true,
  });
  vi.mocked(api.doctorDiagnose).mockReset();
});

describe('toHubRelative', () => {
  it('Hub 内绝对路径 → 正斜杠相对路径；Hub 外 → null', () => {
    expect(toHubRelative('C:/hub', 'C:\\hub\\skills\\demo\\SKILL.md')).toBe('skills/demo/SKILL.md');
    expect(toHubRelative('C:/hub', 'D:\\elsewhere\\SKILL.md')).toBeNull();
    expect(toHubRelative('C:/hub', 'C:\\hub')).toBeNull();
  });
});

describe('DiagnosisPanel', () => {
  it('初始只显示「资产医生」按钮，点击才发起诊断', async () => {
    vi.mocked(api.doctorDiagnose).mockResolvedValue(baseReport());
    renderPanel();
    expect(api.doctorDiagnose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '开始诊断' }));
    await waitFor(() => expect(api.doctorDiagnose).toHaveBeenCalledTimes(1));
    expect(api.doctorDiagnose).toHaveBeenCalledWith({ kind: 'skill', hubRelativePath: 'skills/demo-skill/SKILL.md' });
    // T12：完成后给读屏播报问题数
    expect(await screen.findByRole('status')).toHaveTextContent(/诊断完成：2\s*个问题/);
  });

  it('报告渲染：结论徽标 + 逐条问题（严重度/机械检查标注/准则链接/建议）', async () => {
    vi.mocked(api.doctorDiagnose).mockResolvedValue(baseReport());
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: '开始诊断' }));

    expect(await screen.findByText('需关注')).toBeInTheDocument();
    expect(screen.getByText('高')).toBeInTheDocument();
    expect(screen.getByText('中')).toBeInTheDocument();
    // finding 在报告与修复流选择视图各出现一次（可修复项）
    expect(screen.getAllByText('description 为空')).toHaveLength(2);
    expect(screen.getAllByText('删除基础概念段')).toHaveLength(2);
    // 机械项标注「机械检查」不是链接；自定义准则是回准则页的链接
    expect(screen.getByText('机械检查')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'token-economy' });
    expect(link).toHaveAttribute('href', '/criteria?slug=token-economy');
  });

  it('健康资产正反馈：空 issues 显示「未发现违反已启用准则的问题」不凑数（Scenario 2）', async () => {
    vi.mocked(api.doctorDiagnose).mockResolvedValue(
      baseReport({ overall: 'healthy', issues: [] }),
    );
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: '开始诊断' }));
    expect(await screen.findByText('健康')).toBeInTheDocument();
    expect(screen.getByText('未发现违反已启用准则的问题')).toBeInTheDocument();
  });

  it('cached 与规则集版本披露（Scenario 4/5）', async () => {
    vi.mocked(api.doctorDiagnose).mockResolvedValue(baseReport({ cached: true, rulesVersion: '1.0.0' }));
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: '开始诊断' }));
    expect(await screen.findByText('来自缓存')).toBeInTheDocument();
    expect(screen.getByText(/诊断规则集 v1\.0\.0/)).toBeInTheDocument();
  });

  it('语义评估超时降级：如实标注，静态结论仍展示（Scenario 7.2）', async () => {
    vi.mocked(api.doctorDiagnose).mockResolvedValue(
      baseReport({
        aiEvaluated: false,
        coverage: {
          evaluatedRules: 15,
          skippedRules: 7,
          skippedReasons: [{ mode: 'llm', reason: 'timeout', count: 7 }],
        },
      }),
    );
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: '开始诊断' }));
    expect(await screen.findByText(/本轮语义评估未完成（超时或网络失败）/)).toBeInTheDocument();
    expect(screen.getAllByText('description 为空').length).toBeGreaterThan(0);
  });

  it('AI 未配置机械降级：展示配置引导与入口（Scenario 7 / T11 不再指向技能页）', async () => {    vi.mocked(api.getDoctorSummary).mockResolvedValue({
      kind: 'skill',
      hubRelativePath: 'skills/demo-skill/SKILL.md',
      available: true,
      state: 'never',
      lastRun: null,
      staleReasons: [],
      aiConfigured: false,
      willCallModel: false,
    });
    vi.mocked(api.doctorDiagnose).mockResolvedValue(
      baseReport({ overall: 'at-risk', mechanicalOnly: true, issues: [baseReport().issues[0]], criteriaUsed: [], model: '' }),
    );
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: '开始诊断' }));
    expect(await screen.findByText(/配置 AI 端点后可诊断语义质量问题/)).toBeInTheDocument();
    // 配置入口改为就地打开对话框，不再跳技能页
    expect(screen.getByRole('button', { name: '配置 AI 端点' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '去配置 AI 服务' })).not.toBeInTheDocument();
    expect(screen.getByText('有风险')).toBeInTheDocument();
  });

  it('诊断失败如实展示后端文案，不产生半成品报告（Scenario 8）', async () => {
    vi.mocked(api.doctorDiagnose).mockRejectedValue(new Error('诊断失败：输出无法解析为 JSON'));
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: '开始诊断' }));
    expect(await screen.findByText('诊断失败：输出无法解析为 JSON')).toBeInTheDocument();
  });

  it('报告含可修复问题 → 下方出现修复流入口（add-asset-doctor F4 联动）', async () => {
    vi.mocked(api.doctorDiagnose).mockResolvedValue(baseReport());
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: '开始诊断' }));
    expect(await screen.findByText('需关注')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '修复流' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /生成修复草案/ })).toBeInTheDocument();
  });

  it('机械降级（mechanicalOnly）不提供修复入口', async () => {
    vi.mocked(api.doctorDiagnose).mockResolvedValue(
      baseReport({ overall: 'at-risk', mechanicalOnly: true, issues: [baseReport().issues[0]], criteriaUsed: [], model: '' }),
    );
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: '开始诊断' }));
    await screen.findByText(/配置 AI 端点后可诊断语义质量问题/);
    expect(screen.queryByRole('region', { name: '修复流' })).not.toBeInTheDocument();
  });

  // redesign-asset-lifecycle T17：问题四段结构与忽略清单（spec G3）
  describe('问题结构与忽略（T17）', () => {
    function findingReport(overrides: Partial<DiagnosisReport> = {}): DiagnosisReport {
      return {
        ...baseReport(),
        findings: [
          {
            id: 'f1',
            ruleId: 'skill.description-empty',
            severity: 'high',
            confidence: 'high',
            source: 'rule',
            title: 'description 为空',
            finding: 'frontmatter 缺少 description',
            impact: '技能无法被触发',
            suggestion: '补一句触发描述',
            evidence: [{ hubRelativePath: 'skills/demo-skill/SKILL.md', line: 2, snippet: 'name: demo-skill' }],
            insufficientEvidence: false,
            fixable: true,
            ignored: false,
          },
        ],
        ...overrides,
      };
    }

    it('问题卡固定四段：证据（文件 + 行）/ 判定依据 / 建议 / 应用·忽略', async () => {
      vi.mocked(api.doctorDiagnose).mockResolvedValue(findingReport());
      renderPanel();
      fireEvent.click(screen.getByRole('button', { name: '开始诊断' }));
      await screen.findByText('证据（文件 + 行）');
      expect(screen.getByText('skills/demo-skill/SKILL.md:2')).toBeInTheDocument();
      expect(screen.getByText('判定依据')).toBeInTheDocument();
      expect(screen.getAllByText('补一句触发描述').length).toBeGreaterThan(0);
      expect(screen.getByText('应用 / 忽略')).toBeInTheDocument();
    });

    it('点忽略：持久化调用携带路径与规则，成功后该条退出队列并汇总条数', async () => {
      vi.mocked(api.ignoreDiagnosisFinding).mockResolvedValue({
        ignored: { ruleId: 'skill.description-empty', hubRelativePath: 'skills/demo-skill/SKILL.md', contentHash: 'h', ignoredAt: '2026-12-01T00:00:00.000Z' },
        remainingForRule: 0,
      });
      vi.mocked(api.doctorDiagnose).mockResolvedValue(findingReport());
      renderPanel();
      fireEvent.click(screen.getByRole('button', { name: '开始诊断' }));
      await screen.findByText('证据（文件 + 行）');
      fireEvent.click(screen.getByRole('button', { name: '忽略' }));
      await waitFor(() =>
        expect(api.ignoreDiagnosisFinding).toHaveBeenCalledWith({
          kind: 'skill',
          hubRelativePath: 'skills/demo-skill/SKILL.md',
          ruleId: 'skill.description-empty',
        }),
      );
      await waitFor(() => expect(screen.queryByText('证据（文件 + 行）')).not.toBeInTheDocument());
      expect(screen.getByText('已忽略 1 条')).toBeInTheDocument();
    });

    it('点应用修复：就地提示进入修复流（应用仍只经修复流确认写入）', async () => {
      vi.mocked(api.doctorDiagnose).mockResolvedValue(findingReport());
      renderPanel();
      fireEvent.click(screen.getByRole('button', { name: '开始诊断' }));
      await screen.findByText('证据（文件 + 行）');
      expect(screen.queryByTestId('apply-entry')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '应用修复' }));
      expect(screen.getByTestId('apply-entry')).toHaveTextContent(/修复流/);
    });

    it('已忽略的问题不出现在队列（服务端按内容哈希标记 ignored）', async () => {
      vi.mocked(api.doctorDiagnose).mockResolvedValue(
        findingReport({ findings: [findingReport().findings![0]!, { ...findingReport().findings![0]!, id: 'f2', ruleId: 'skill.other', title: '其他问题', ignored: true }] }),
      );
      renderPanel();
      fireEvent.click(screen.getByRole('button', { name: '开始诊断' }));
      await screen.findByText('证据（文件 + 行）');
      expect(screen.queryByText('其他问题')).not.toBeInTheDocument();
      expect(screen.getByText('已忽略 1 条')).toBeInTheDocument();
    });
  });
});

