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

describe('AssemblyView 六层装配', () => {
  it('按接口顺序渲染六层，并显示数量、时机、常驻/按需和 token 估算', () => {
    const { container } = render(<AssemblyView data={assembly()} />);
    const layers = screen.getAllByRole('article');

    expect(layers.map((node) => node.dataset.layerKey)).toEqual(LAYER_ORDER);
    expect(layers.map((node) => within(node).getByRole('heading').textContent)).toEqual(LABELS);
    expect(within(layers[0]).getByText('1 条')).toBeInTheDocument();
    expect(within(layers[0]).getByText('常驻 · 每轮都付费')).toBeInTheDocument();
    expect(within(layers[0]).getByText('≈ 100 tokens · 估算')).toBeInTheDocument();
    expect(within(layers[4]).getByText('按需 · 触发时才加载')).toBeInTheDocument();
    expect(screen.getByText('每轮常驻 ≈ 400 tokens')).toBeInTheDocument();
    expect(screen.getByTitle('仅统计前四层中可估算的常驻 token；无法估算的层不计入合计。')).toBeInTheDocument();
    expect(container.querySelectorAll('[draggable="true"]')).toHaveLength(0);
  });

  it('层名、类别和条目均来自接口，不写死展示数据', () => {
    const data = assembly();
    data.layers[0] = layer(0, {
      label: '接口身份层',
      items: [{ id: 'custom', name: '接口条目', category: 'dynamic-category', tokens: 7 }],
    });
    render(<AssemblyView data={data} />);

    expect(screen.getByRole('heading', { name: '接口身份层' })).toBeInTheDocument();
    expect(screen.getByText('接口条目')).toBeInTheDocument();
    expect(screen.getByText('dynamic-category')).toBeInTheDocument();
  });

  it('null 显示为无法估算，并在合计旁明确说明未计入', () => {
    const data = assembly();
    data.layers[1] = layer(1, { tokens: null });
    data.incompleteLayers = ['memory'];
    data.totalAlwaysTokens = 300;
    render(<AssemblyView data={data} />);

    const memory = screen.getByTestId('assembly-layer-memory');
    expect(within(memory).getByText('— · 无法估算')).toBeInTheDocument();
    expect(screen.getByText('每轮常驻 ≈ 300 tokens')).toBeInTheDocument();
    expect(screen.getByText('部分层无法估算，未计入合计')).toBeInTheDocument();
    expect(screen.queryByText('每轮常驻 ≈ 0 tokens')).not.toBeInTheDocument();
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

  it('云端记忆如实标注不可接管，同层文件条目仍可调用 onSelect 且不出现假抽屉', () => {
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

  it('supported 空层显示空态，不谎报资产箱整体为空', () => {
    const data = assembly();
    data.layers[5] = layer(5, { count: 0, tokens: 0, items: [] });
    render(<AssemblyView data={data} />);

    expect(within(screen.getByTestId('assembly-layer-deep')).getByText('此层暂无条目')).toBeInTheDocument();
    expect(screen.queryByText('我的资产箱还没有资产')).not.toBeInTheDocument();
  });
});
