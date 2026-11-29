/**
 * SkillDetail 收藏到我的库交互测试
 *
 * spec: add-skill-curation / refactor-skill-origin-taxonomy
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SkillDetail } from './SkillDetail';
import { api } from '@/lib/api';
import { Toaster } from '@/components/ui/toast';
import { useToastStore } from '@/lib/toast-store';
import type { SkillInfo } from '@/types/api';

beforeEach(() => {
  useToastStore.getState().reset();
});

function skill(partial: Partial<SkillInfo> & { id: string; name: string; functionCategory: SkillInfo['functionCategory']; provenance: SkillInfo['provenance'] }): SkillInfo {
  return {
    description: '',
    tool: 'trae',
    path: `/x/${partial.id}/SKILL.md`,
    version: '',
    functionSource: 'keyword',
    variants: 0,
    inLibrary: false,
    ...partial,
  };
}

const marketSkill = skill({
  id: 'airbnb',
  name: 'airbnb',
  description: '旅行预订技能',
  functionCategory: 'other',
  provenance: 'marketplace',
});

const libraryCurated = skill({
  id: 'airbnb',
  name: 'airbnb',
  description: '旅行预订技能',
  functionCategory: 'other',
  provenance: 'marketplace',
  inLibrary: true,
  tool: 'hub',
  source: 'marketplace:/x/airbnb/SKILL.md',
});

const libraryGithub = skill({
  id: 'gh-skill',
  name: 'gh-skill',
  description: '来自 GitHub 的技能',
  functionCategory: 'other',
  provenance: 'github',
  inLibrary: true,
  tool: 'hub',
  source: 'github:acme/skills@abc123:skills/gh-skill/SKILL.md',
});

const librarySelfBuilt = skill({
  id: 'mine',
  name: 'mine',
  description: '自建技能',
  functionCategory: 'other',
  provenance: 'self',
  inLibrary: true,
  tool: 'hub',
});

function renderDetail(s: SkillInfo, onCurated: (skill: SkillInfo) => void = vi.fn()): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <SkillDetail skill={s} onClose={vi.fn()} onCurated={onCurated} />
      <Toaster />
    </QueryClientProvider>,
  );
}

describe('SkillDetail 收藏到我的库', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getSkill').mockResolvedValue({ skill: marketSkill, rawContent: '# airbnb\n内容' });
    vi.spyOn(api, 'curateSkill').mockResolvedValue({ skill: libraryCurated });
    vi.spyOn(api, 'listSkills').mockResolvedValue({
      total: 1,
      items: [libraryCurated],
      countByFunction: {
        coding: 0, writing: 0, browser: 0, data: 0, devops: 0,
        'ai-integration': 0, design: 0, research: 0, other: 1,
      },
      countByProvenance: { self: 0, marketplace: 1, plugin: 0, builtin: 0 },
      countByStatus: { in: 1, out: 0 },
      countByScope: { asset: 1, workspace: 0, environment: 0  },
    });
  });

  it('未入库技能提供收藏按钮，点击出现名称预填对话框', async () => {
    renderDetail(marketSkill);
    fireEvent.click(await screen.findByRole('button', { name: '收藏到我的库' }));
    const input = (await screen.findByLabelText('收藏技能名称')) as HTMLInputElement;
    expect(input.value).toBe('airbnb');
    expect(api.curateSkill).not.toHaveBeenCalled();
  });

  it('确认收藏调用接口（默认沿用源名）并切换详情到新技能', async () => {
    const onCurated = vi.fn();
    renderDetail(marketSkill, onCurated);
    fireEvent.click(await screen.findByRole('button', { name: '收藏到我的库' }));
    fireEvent.click(await screen.findByRole('button', { name: '确认收藏' }));
    await waitFor(() => {
      expect(api.curateSkill).toHaveBeenCalledWith({ id: 'airbnb', name: 'airbnb' });
    });
    await waitFor(() => {
      expect(onCurated).toHaveBeenCalledWith(libraryCurated);
    });
  });

  it('改名收藏：提交时传入修改后的名称', async () => {
    renderDetail(marketSkill);
    fireEvent.click(await screen.findByRole('button', { name: '收藏到我的库' }));
    fireEvent.change(await screen.findByLabelText('收藏技能名称'), { target: { value: 'airbnb-travel' } });
    fireEvent.click(screen.getByRole('button', { name: '确认收藏' }));
    await waitFor(() => {
      expect(api.curateSkill).toHaveBeenCalledWith({ id: 'airbnb', name: 'airbnb-travel' });
    });
  });

  it('同名冲突提示错误且对话框保持打开', async () => {
    vi.spyOn(api, 'curateSkill').mockRejectedValue(new Error('同名技能已存在：airbnb（来源：marketplace）'));
    renderDetail(marketSkill);
    fireEvent.click(await screen.findByRole('button', { name: '收藏到我的库' }));
    fireEvent.click(await screen.findByRole('button', { name: '确认收藏' }));
    await waitFor(() => {
      expect(screen.getByText('收藏失败')).toBeInTheDocument();
      expect(screen.getByText('同名技能已存在：airbnb（来源：marketplace）')).toBeInTheDocument();
    });
    expect(screen.getByLabelText('收藏技能名称')).toBeInTheDocument();
  });

  it('库内技能不显示收藏按钮', async () => {
    renderDetail(librarySelfBuilt);
    await screen.findByRole('button', { name: '编辑' });
    expect(screen.queryByRole('button', { name: '收藏到我的库' })).not.toBeInTheDocument();
  });

  it('副本数按 variants 数值渲染（contract: variants: number），多副本不炸', async () => {
    renderDetail(skill({ id: 'multi', name: 'multi', functionCategory: 'other', provenance: 'self', variants: 2 }));
    expect(await screen.findByText(/共 3 个副本/)).toBeInTheDocument();
    expect(screen.getByText('/x/multi/SKILL.md')).toBeInTheDocument();
  });
});

describe('SkillDetail 收藏来源徽章', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getSkill').mockResolvedValue({ skill: libraryCurated, rawContent: '# airbnb' });
  });

  it('收藏自市场的库内技能显示「来自 市场安装」与源路径', async () => {
    renderDetail(libraryCurated);
    expect(await screen.findByText(/来自 市场/)).toBeInTheDocument();
    expect(screen.getByText('/x/airbnb/SKILL.md')).toBeInTheDocument();
  });

  it('出处为自建的库内技能不显示来源徽章', async () => {
    renderDetail(librarySelfBuilt);
    await screen.findByRole('button', { name: '编辑' });
    expect(screen.queryByText(/来自/)).not.toBeInTheDocument();
  });

  it('收藏自 GitHub 源的库内技能显示「来自 GitHub 源」（add-github-skill-source D5）', async () => {
    vi.spyOn(api, 'getSkill').mockResolvedValue({ skill: libraryGithub, rawContent: '# gh' });
    renderDetail(libraryGithub);
    expect(await screen.findByText(/来自 GitHub 源/)).toBeInTheDocument();
  });
});

describe('SkillDetail AI 智能分类', () => {
  const aiConfig = { baseUrl: 'https://api.example.com/v1', model: 'lite-model', hasApiKey: true, diagnosisDepth: 'quality' as const };

  beforeEach(() => {
    vi.spyOn(api, 'getSkill').mockResolvedValue({ skill: marketSkill, rawContent: '# airbnb\n内容' });
  });

  it('详情面板显示分类来源徽章（AI 源）', async () => {
    renderDetail({ ...marketSkill, functionSource: 'ai' });
    expect(await screen.findByText('AI')).toBeInTheDocument();
  });

  it('单条 AI 分类：以当前技能 id 调用接口，成功后刷新详情', async () => {
    vi.spyOn(api, 'getAiClassifyConfig').mockResolvedValue(aiConfig);
    vi.spyOn(api, 'aiClassifySkills').mockResolvedValue({
      classified: [{ ...marketSkill, functionSource: 'ai' }],
      cacheHits: 0,
      skipped: [],
      failed: [],
    });
    renderDetail(marketSkill);
    fireEvent.click(await screen.findByRole('button', { name: 'AI 分类' }));
    await waitFor(() => {
      expect(api.aiClassifySkills).toHaveBeenCalledWith(['airbnb']);
    });
    // 初始加载 1 次 + 分类成功刷新 1 次
    await waitFor(() => {
      expect(api.getSkill).toHaveBeenCalledTimes(2);
    });
  });

  it('未配置时单条分类弹配置对话框，不发起分类请求', async () => {
    vi.spyOn(api, 'getAiClassifyConfig').mockResolvedValue({ baseUrl: '', model: '', hasApiKey: false, diagnosisDepth: 'quality' });
    const classifySpy = vi.spyOn(api, 'aiClassifySkills');
    renderDetail(marketSkill);
    fireEvent.click(await screen.findByRole('button', { name: 'AI 分类' }));
    expect(await screen.findByLabelText('AI 分类 Base URL')).toBeInTheDocument();
    expect(classifySpy).not.toHaveBeenCalled();
  });

  it('配置保存成功后自动续跑单条分类', async () => {
    vi.spyOn(api, 'getAiClassifyConfig').mockResolvedValue({ baseUrl: '', model: '', hasApiKey: false, diagnosisDepth: 'quality' });
    vi.spyOn(api, 'saveAiClassifyConfig').mockResolvedValue(aiConfig);
    vi.spyOn(api, 'aiClassifySkills').mockResolvedValue({
      classified: [], cacheHits: 0, skipped: [], failed: [],
    });
    renderDetail(marketSkill);
    fireEvent.click(await screen.findByRole('button', { name: 'AI 分类' }));
    fireEvent.change(await screen.findByLabelText('AI 分类 Base URL'), { target: { value: 'https://api.example.com/v1' } });
    fireEvent.change(screen.getByLabelText('AI 分类模型'), { target: { value: 'lite-model' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => {
      expect(api.aiClassifySkills).toHaveBeenCalledWith(['airbnb']);
    });
  });
});

describe('SkillDetail 资产医生入口', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getSkill').mockResolvedValue({ skill: librarySelfBuilt, rawContent: '# mine\n内容' });
    vi.spyOn(api, 'getAiClassifyConfig').mockResolvedValue({ baseUrl: '', model: '', hasApiKey: false, diagnosisDepth: 'quality' });
    vi.spyOn(api, 'getDoctorSummary').mockResolvedValue({
      kind: 'skill',
      hubRelativePath: 'skills/mine/SKILL.md',
      available: true,
      state: 'never',
      lastRun: null,
      staleReasons: [],
      aiConfigured: true,
      willCallModel: true,
    });
  });

  it('库内技能且路径在 Hub 根内 → 渲染「资产医生」入口（add-asset-doctor E6）', async () => {
    vi.spyOn(api, 'getHubHealth').mockResolvedValue({
      hubRoot: '/x', hubExists: true, hubTomlExists: true, fileCountByCategory: {}, totalFiles: 1,
    });
    renderDetail(librarySelfBuilt);
    expect(await screen.findByRole('button', { name: '开始诊断' })).toBeInTheDocument();
  });

  it('库内但路径不在 Hub 根内 → 入口隐藏（医生只服务库内资产）', async () => {
    vi.spyOn(api, 'getHubHealth').mockResolvedValue({
      hubRoot: '/z', hubExists: true, hubTomlExists: true, fileCountByCategory: {}, totalFiles: 0,
    });
    renderDetail(librarySelfBuilt);
    await screen.findByRole('button', { name: '编辑' });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: '开始诊断' })).toBeNull();
  });

  it('环境条目（inLibrary=false）不提供医生入口', async () => {
    vi.spyOn(api, 'getHubHealth').mockResolvedValue({
      hubRoot: '/x', hubExists: true, hubTomlExists: true, fileCountByCategory: {}, totalFiles: 1,
    });
    renderDetail(marketSkill);
    await screen.findByRole('button', { name: 'AI 分类' });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: '开始诊断' })).toBeNull();
  });
});

describe('SkillDetail 职能色点（spec skill-function-color）', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getSkill').mockResolvedValue({ skill: marketSkill, rawContent: '# airbnb' });
  });

  it('职能行带色点，颜色与卡面同一套令牌', async () => {
    const coding = { ...marketSkill, functionCategory: 'coding' as const };
    vi.spyOn(api, 'getSkill').mockResolvedValue({ skill: coding, rawContent: '# airbnb' });
    const { container } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <SkillDetail skill={coding} onClose={vi.fn()} onCurated={vi.fn()} />
      </QueryClientProvider>,
    );
    const dot = container.querySelector('[data-function="coding"]');
    expect(dot).toBeInTheDocument();
    expect(dot?.className).toContain('bg-fn-coding');
    // 色点旁必须有中文职能名
    expect(await screen.findByText('编码开发')).toBeInTheDocument();
  });
});

describe('SkillDetail 调整分类确认流（spec inline-function-confirm）', () => {
  it('展开 → 选择 → 应用：只发一次请求并提示可撤销', async () => {
    const coding = { ...marketSkill, functionCategory: 'coding' as const };
    vi.spyOn(api, 'getSkill').mockResolvedValue({ skill: coding, rawContent: '# airbnb' });
    vi.spyOn(api, 'overrideSkillFunction').mockResolvedValue({ skill: { ...coding, functionCategory: 'data' } });
    renderDetail(coding);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /调整分类/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'data' } });
    fireEvent.click(screen.getByRole('button', { name: '应用' }));
    await waitFor(() => expect(api.overrideSkillFunction).toHaveBeenCalledWith('airbnb', 'data'));
    expect(api.overrideSkillFunction).toHaveBeenCalledTimes(1);
    expect(useToastStore.getState().toasts[0]?.title).toBe('已改为 数据处理');
    expect(useToastStore.getState().toasts[0]?.action?.label).toBe('撤销');
  });

  it('确认区展开时按 Esc 只收确认区，不关闭详情', async () => {
    const coding = { ...marketSkill, functionCategory: 'coding' as const };
    vi.spyOn(api, 'getSkill').mockResolvedValue({ skill: coding, rawContent: '# airbnb' });
    const onClose = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <SkillDetail skill={coding} onClose={onClose} onCurated={vi.fn()} />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /调整分类/ }));
    expect(screen.getByRole('combobox')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

/** spec refactor-skill-catalog T9：最近更新、分类依据、摘要时间与过期提示 */
describe('SkillDetail 分类依据与体检摘要', () => {
  const catalogSkill = skill({
    id: 'demo-a',
    name: 'demo-a',
    functionCategory: 'coding',
    provenance: 'plugin',
    inLibrary: true,
    tool: 'hub',
    provenanceGroup: 'platform',
    provenanceBasis: 'metadata',
    functionBasis: 'keyword',
    lastModifiedAt: '2026-11-14T08:30:00.000Z',
    diagnosis: {
      overall: 'needs-attention',
      issueCounts: { high: 1, medium: 2, low: 0 },
      mechanicalOnly: true,
      rulesVersion: '1.0.0',
      model: '',
      checkedAt: '2026-11-13T09:15:00.000Z',
      stale: false,
    },
  });

  beforeEach(() => {
    vi.spyOn(api, 'getSkill').mockResolvedValue({ skill: catalogSkill, rawContent: '# demo-a' });
  });

  it('展示最近更新、来源与用途的分类依据', async () => {
    renderDetail(catalogSkill);
    expect(await screen.findByText('最近更新')).toBeInTheDocument();
    expect(screen.getByText('平台自带 · 元数据')).toBeInTheDocument();
    expect(screen.getByText('编码开发 · 关键词')).toBeInTheDocument();
  });

  it('展示摘要时间与问题数，机械降级有标注', async () => {
    renderDetail(catalogSkill);
    const checkedAt = await screen.findByText(/3 个问题/);
    expect(checkedAt).toHaveTextContent('需关注');
    expect(checkedAt).toHaveTextContent('仅机械检查');
    expect(screen.queryByText(/已过期/)).not.toBeInTheDocument();
  });

  it('摘要过期时明确提示已过期且不计入看板合计', async () => {
    const stale = {
      ...catalogSkill,
      diagnosis: catalogSkill.diagnosis === undefined ? undefined : { ...catalogSkill.diagnosis, stale: true },
    };
    vi.spyOn(api, 'getSkill').mockResolvedValue({ skill: stale, rawContent: '# demo-a' });
    renderDetail(stale);
    expect(await screen.findByText(/体检结果已过期/)).toBeInTheDocument();
  });
});

