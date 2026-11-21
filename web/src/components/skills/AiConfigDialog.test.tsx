/**
 * AiConfigDialog 预设测试（add-zero-config-onboarding T11）
 *
 * - 不传 presets：行为与原来完全一致（无预设按钮）
 * - 传 presets：渲染预设按钮，点击只填充地址与模型名，绝不预置 Key
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AiConfigDialog, type AiConfigPreset } from './AiConfigDialog';
import { api } from '@/lib/api';

const configView = { baseUrl: '', model: '', hasApiKey: false, diagnosisDepth: 'quality' as const };

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(api, 'getAiClassifyConfig').mockResolvedValue(configView);
  vi.spyOn(api, 'saveAiClassifyConfig').mockResolvedValue(configView);
  vi.spyOn(api, 'testAiConnection').mockResolvedValue({
    ok: true,
    latencyMs: 123,
    model: 'lite-model',
  });
});

const presets: AiConfigPreset[] = [
  { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { id: 'doubao', label: '豆包', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', model: 'doubao-seed-1-6' },
];

async function open(): Promise<void> {
  render(<AiConfigDialog open onOpenChange={() => undefined} onSaved={() => undefined} />);
  // 字段在配置加载完成后才渲染
  await screen.findByLabelText('AI 分类 Base URL');
}

describe('AiConfigDialog（T11）', () => {
  it('不传 presets：不渲染预设按钮（向后兼容）', async () => {
    await open();
    expect(screen.queryByText('DeepSeek')).toBeNull();
    expect(screen.getByLabelText('AI 分类 Base URL')).toBeInTheDocument();
  });

  it('传 presets：渲染预设，点击只填地址与模型，Key 留空', async () => {
    render(
      <AiConfigDialog
        open
        onOpenChange={() => undefined}
        onSaved={() => undefined}
        presets={presets}
      />,
    );
    await screen.findByLabelText('AI 分类 Base URL');

    fireEvent.click(screen.getByRole('button', { name: 'DeepSeek' }));
    expect(screen.getByLabelText('AI 分类 Base URL')).toHaveValue('https://api.deepseek.com/v1');
    expect(screen.getByLabelText('AI 分类模型')).toHaveValue('deepseek-chat');
    expect(screen.getByLabelText('AI 分类 API Key')).toHaveValue('');

    fireEvent.click(screen.getByRole('button', { name: '豆包' }));
    expect(screen.getByLabelText('AI 分类 Base URL')).toHaveValue('https://ark.cn-beijing.volces.com/api/v3');
    expect(screen.getByLabelText('AI 分类 API Key')).toHaveValue('');
  });
});

describe('AiConfigDialog 连通性测试', () => {
  it('点击测试连接成功后展示模型与延迟', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('AI 分类 Base URL'), {
      target: { value: 'https://llm.test/v1' },
    });
    fireEvent.change(screen.getByLabelText('AI 分类模型'), { target: { value: 'lite-model' } });
    fireEvent.change(screen.getByLabelText('AI 分类 API Key'), { target: { value: 'sk-draft' } });

    fireEvent.click(screen.getByTestId('ai-test-connection'));

    const result = await screen.findByTestId('ai-test-result');
    expect(result).toHaveTextContent('连接成功');
    expect(result).toHaveTextContent('lite-model');
    expect(result).toHaveTextContent('123ms');
    expect(api.testAiConnection).toHaveBeenCalledWith({
      baseUrl: 'https://llm.test/v1',
      apiKey: 'sk-draft',
      model: 'lite-model',
    });
  });

  it('模型侧失败时展示失败原因，不弹保存错误', async () => {
    vi.spyOn(api, 'testAiConnection').mockResolvedValue({
      ok: false,
      latencyMs: 20,
      model: 'lite-model',
      message: 'LLM 返回 401：invalid api key',
    });
    await open();
    fireEvent.click(screen.getByTestId('ai-test-connection'));

    const result = await screen.findByTestId('ai-test-result');
    expect(result).toHaveTextContent('连接失败');
    expect(result).toHaveTextContent('401');
  });

  it('apiKey 留空时请求体不带 apiKey（交给后端沿用已存值）', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('AI 分类 Base URL'), {
      target: { value: 'https://llm.test/v1' },
    });
    fireEvent.change(screen.getByLabelText('AI 分类模型'), { target: { value: 'lite-model' } });

    fireEvent.click(screen.getByTestId('ai-test-connection'));

    await screen.findByTestId('ai-test-result');
    expect(api.testAiConnection).toHaveBeenCalledWith({
      baseUrl: 'https://llm.test/v1',
      apiKey: undefined,
      model: 'lite-model',
    });
  });
});

describe('AiConfigDialog 诊断深度（高级）', () => {
  it('默认优先深度；切到优先速度后随保存一起提交', async () => {
    await open();
    expect(screen.getByTestId('ai-depth-quality')).toBeInTheDocument();
    expect(screen.getByTestId('ai-depth-speed')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('AI 分类 Base URL'), {
      target: { value: 'https://llm.test/v1' },
    });
    fireEvent.change(screen.getByLabelText('AI 分类模型'), { target: { value: 'lite-model' } });
    fireEvent.change(screen.getByLabelText('AI 分类 API Key'), { target: { value: 'sk-x' } });
    fireEvent.click(screen.getByTestId('ai-depth-speed'));

    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await vi.waitFor(() =>
      expect(api.saveAiClassifyConfig).toHaveBeenCalledWith(
        expect.objectContaining({ diagnosisDepth: 'speed' }),
      ),
    );
  });

  it('读取到已保存的优先速度时，弹窗默认选中优先速度', async () => {
    vi.spyOn(api, 'getAiClassifyConfig').mockResolvedValue({
      baseUrl: 'https://llm.test/v1',
      model: 'lite-model',
      hasApiKey: true,
      diagnosisDepth: 'speed',
    });
    await open();
    fireEvent.change(screen.getByLabelText('AI 分类模型'), { target: { value: 'lite-model' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await vi.waitFor(() =>
      expect(api.saveAiClassifyConfig).toHaveBeenCalledWith(
        expect.objectContaining({ diagnosisDepth: 'speed' }),
      ),
    );
  });
});
