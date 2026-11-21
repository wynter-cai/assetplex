/**
 * 设置页 AI 诊断模型卡片测试
 *
 * - 未配置时展示「未配置」与配置按钮，点击打开配置弹窗
 * - 已配置时展示状态与模型/端点信息，按钮变为「修改配置」
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AiModelSettingsCard } from './AiModelSettingsCard';
import { api } from '@/lib/api';

const emptyConfig = { baseUrl: '', model: '', hasApiKey: false, diagnosisDepth: 'quality' as const };
const savedConfig = {
  baseUrl: 'https://llm.test/v1',
  model: 'lite-model',
  hasApiKey: true,
  diagnosisDepth: 'quality' as const,
};

function renderCard(): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AiModelSettingsCard />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(api, 'getAiClassifyConfig').mockResolvedValue(emptyConfig);
  vi.spyOn(api, 'saveAiClassifyConfig').mockResolvedValue(emptyConfig);
});

describe('设置页 AI 诊断模型卡片', () => {
  it('未配置时显示「未配置」和配置按钮', async () => {
    renderCard();
    expect(await screen.findByText('未配置')).toBeInTheDocument();
    expect(screen.getByTestId('settings-ai-config-open')).toHaveTextContent('配置模型');
  });

  it('已配置时显示「已配置」、模型、端点与诊断深度', async () => {
    vi.mocked(api.getAiClassifyConfig).mockResolvedValue(savedConfig);
    renderCard();
    expect(await screen.findByText('已配置')).toBeInTheDocument();
    expect(screen.getByTestId('settings-ai-detail')).toHaveTextContent('lite-model');
    expect(screen.getByTestId('settings-ai-detail')).toHaveTextContent('https://llm.test/v1');
    expect(screen.getByTestId('settings-ai-detail')).toHaveTextContent('优先深度');
    expect(screen.getByTestId('settings-ai-config-open')).toHaveTextContent('修改配置');
  });

  it('优先速度时卡片展示「优先速度」', async () => {
    vi.mocked(api.getAiClassifyConfig).mockResolvedValue({
      ...savedConfig,
      diagnosisDepth: 'speed',
    });
    renderCard();
    expect(await screen.findByText('已配置')).toBeInTheDocument();
    expect(screen.getByTestId('settings-ai-detail')).toHaveTextContent('优先速度');
  });

  it('点击配置按钮打开 AI 配置弹窗', async () => {
    renderCard();
    fireEvent.click(await screen.findByTestId('settings-ai-config-open'));
    expect(await screen.findByLabelText('AI 分类 Base URL')).toBeInTheDocument();
    expect(screen.getByText('AI 分类配置')).toBeInTheDocument();
  });
});
