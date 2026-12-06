import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AssemblyView } from './AssemblyView';
import type { AssemblyItem, AssemblyLayer, AssemblyResponse } from '@/types/api';

const LAYER_ORDER: AssemblyLayer['key'][] = [
  'identity',
  'memory',
  'catalog',
  'tools',
  'body',
  'deep',
];

const LABELS = ['身份', '记忆', '能力目录', '工具目录', '按需正文', '深度资源'];

function layer(index: number, overrides: Partial<AssemblyLayer> = {}): AssemblyLayer {
  const key = LAYER_ORDER[index];
  const item: AssemblyItem = {
    id: `${key}/demo`,
    name: `${key} 示例条目`,
    category: '接口类别',
    path: `demo/${key}/entry.md`,
    tokens: 100,
  };
  return {
    key,
    label: LABELS[index],
    mode: index < 4 ? 'always' : 'on-demand',
    support: 'supported',
    count: 1,
    tokens: 100,
    items: [item],
    ...overrides,
  };
}

function assembly(overrides: Partial<AssemblyResponse> = {}): AssemblyResponse {
  return {
    tool: { id: 'vault', name: '我的资产箱' },
    layers: LAYER_ORDER.map((_, index) => layer(index)),
    totalAlwaysTokens: 400,
    incompleteLayers: [],
    ...overrides,
  };
}

function headerOf(key: string): HTMLElement {
  const article = screen.getByTestId(`assembly-layer-${key}`);
  return within(article).getAllByRole('button')[0];
}

describe('AssemblyView 装配视图降噪', () => {
  it('四张统计卡压成一行摘要，并显示常驻 tokens、资产数、层数与已连接工具', () => {
    render(<AssemblyView data={assembly()} connectedToolCount={3} />);

    expect(screen.getByText('400 tokens 每轮固定开销')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '查看构成' })).toBeInTheDocument();
    expect(screen.getByText('6 项资产')).toBeInTheDocument();
    expect(screen.getByText('6 层装配')).toBeInTheDocument();
    expect(screen.getByText('已连接 3 个工具')).toBeInTheDocument();
    expect(screen.queryByText('当前工具')).not.toBeInTheDocument();
  });

  it('未分发提示只在数据就绪时出现', () => {
    const { rerender } = render(
      <AssemblyView data={assembly()} connectedToolCount={3} undistributedCount={7} />,
    );
    expect(screen.getByText('7 项没分发到全部工具')).toBeInTheDocument();

    rerender(<AssemblyView data={assembly()} connectedToolCount={3} undistributedCount={null} />);
    expect(screen.queryByText(/没分发到全部工具/)).not.toBeInTheDocument();
  });

  it('默认展开身份 / 记忆 / 能力目录，其余折叠成一行', () => {
    render(<AssemblyView data={assembly()} />);

    expect(screen.getByText('identity 示例条目')).toBeInTheDocument();
    expect(screen.getByText('memory 示例条目')).toBeInTheDocument();
    expect(screen.getByText('catalog 示例条目')).toBeInTheDocument();
    expect(screen.queryByText('tools 示例条目')).not.toBeInTheDocument();
    expect(screen.queryByText('body 示例条目')).not.toBeInTheDocument();
    expect(screen.queryByText('deep 示例条目')).not.toBeInTheDocument();

    // 折叠层标题行仍显示层名、条目数、模式与 tokens
    const tools = screen.getByTestId('assembly-layer-tools');
    expect(within(tools).getByRole('heading', { name: '工具目录' })).toBeInTheDocument();
    expect(within(tools).getByText('1 条')).toBeInTheDocument();
    expect(within(tools).getByText('常驻 · 每轮都付费')).toBeInTheDocument();
    expect(within(tools).getByText('≈ 100 tokens · 25.0%')).toBeInTheDocument();
  });

  it('点击标题行可展开 / 收起，箭头状态同步', () => {
    render(<AssemblyView data={assembly()} />);
    const header = headerOf('identity');
    expect(header).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('identity 示例条目')).toBeInTheDocument();

    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('identity 示例条目')).not.toBeInTheDocument();

    fireEvent.click(header);
    expect(screen.getByText('identity 示例条目')).toBeInTheDocument();
  });

  it('能力目录展开时显示 token 构成条与各层数值', () => {
    render(<AssemblyView data={assembly()} />);

    expect(screen.getByTestId('token-mix')).toBeInTheDocument();
    expect(screen.getByText('身份 100')).toBeInTheDocument();
    expect(screen.getByText('能力目录 100')).toBeInTheDocument();
    expect(screen.queryByText('按需正文 100')).not.toBeInTheDocument();
  });

  it('条目超过 5 条时只展开前 5 条，其余折叠为「还有 N 条」', () => {
    const data = assembly();
    data.layers[2] = layer(2, {
      count: 7,
      items: Array.from({ length: 7 }, (_, index) => ({
        id: `catalog/${index}`,
        name: `目录条目 ${index + 1}`,
        category: 'demo',
        tokens: 10,
      })),
    });
    render(<AssemblyView data={data} />);

    expect(screen.getByText('目录条目 5')).toBeInTheDocument();
    expect(screen.queryByText('目录条目 6')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '还有 2 条' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '还有 2 条' }));
    expect(screen.getByText('目录条目 6')).toBeInTheDocument();
    expect(screen.getByText('目录条目 7')).toBeInTheDocument();
  });

  it('null 显示为无法估算，并在合计旁说明未计入', () => {
    const data = assembly();
    data.layers[1] = layer(1, { tokens: null });
    data.incompleteLayers = ['memory'];
    data.totalAlwaysTokens = 300;
    render(<AssemblyView data={data} />);

    const memory = screen.getByTestId('assembly-layer-memory');
    expect(within(memory).getByText('— · 无法估算')).toBeInTheDocument();
    expect(screen.getByText('300 tokens 每轮固定开销')).toBeInTheDocument();
    expect(screen.getByText('部分层无法估算，未计入合计')).toBeInTheDocument();
  });

  it('unsupported 灰显并显示 reason，unknown 不伪装成 0 或支持', () => {
    const data = assembly();
    data.layers[1] = layer(1, {
      support: 'unsupported',
      reason: '该工具不支持此层',
      count: 0,
      tokens: null,
      items: [],
    });
    data.layers[2] = layer(2, {
      support: 'unknown',
      reason: '该工具未提供此层信息',
      count: 0,
      tokens: null,
      items: [],
    });
    render(<AssemblyView data={data} />);

    const unsupported = screen.getByTestId('assembly-layer-memory');
    const unknown = screen.getByTestId('assembly-layer-catalog');
    expect(unsupported).toHaveAttribute('data-support', 'unsupported');
    expect(unsupported).toHaveClass('opacity-60');
    expect(within(unsupported).getByText('不支持')).toBeInTheDocument();
    expect(within(unsupported).getByText('该工具不支持此层')).toBeInTheDocument();
    expect(unknown).toHaveAttribute('data-support', 'unknown');
    expect(within(unknown).getByText('未知')).toBeInTheDocument();
    expect(within(unknown).getByText('该工具未提供此层信息')).toBeInTheDocument();
    expect(within(unknown).queryByText(/0 条|≈ 0/)).not.toBeInTheDocument();
    expect(within(unknown).getByText('— · 无法估算')).toBeInTheDocument();
  });

  it('云端记忆如实标注不可接管，同层文件条目仍可调用 onSelect', () => {
    const fileItem: AssemblyItem = {
      id: 'memory/local.md',
      name: '本地记忆',
      category: 'memory',
      tokens: 80,
    };
    const cloudItem: AssemblyItem = {
      id: 'memory/cloud',
      name: '云端来源',
      category: 'memory',
      tokens: null,
    };
    const data = assembly();
    data.layers[1] = layer(1, {
      count: 2,
      tokens: null,
      reason: '包含云端记忆，本机不可读取，未计入 token',
      items: [fileItem, cloudItem],
    });
    data.incompleteLayers = ['memory'];
    const onSelect = vi.fn();
    render(<AssemblyView data={data} onSelect={onSelect} />);

    const memory = screen.getByTestId('assembly-layer-memory');
    expect(within(memory).getByText('云端记忆，本机不可读取')).toBeInTheDocument();
    expect(within(memory).getByText('不可接管')).toBeInTheDocument();
    expect(within(memory).getByText('本地记忆')).toBeInTheDocument();
    expect(within(memory).queryByRole('button', { name: /分发/ })).not.toBeInTheDocument();
    fireEvent.click(within(memory).getByRole('button', { name: /本地记忆/ }));
    expect(onSelect).toHaveBeenCalledWith(fileItem);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('supported 空层展开后显示空态，不谎报资产箱整体为空', () => {
    const data = assembly();
    data.layers[5] = layer(5, { count: 0, tokens: 0, items: [] });
    render(<AssemblyView data={data} />);

    const deep = screen.getByTestId('assembly-layer-deep');
    fireEvent.click(headerOf('deep'));
    expect(within(deep).getByText('此层暂无条目')).toBeInTheDocument();
    expect(screen.queryByText('我的资产箱还没有资产')).not.toBeInTheDocument();
  });
});
