import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AssetFilters } from './AssetFilters';
import {
  DEFAULT_ASSET_LIST_FILTERS,
  ORIGIN_LABELS,
  ORIGIN_ORDER,
} from './asset-list-model';
import { makeCategoryDescriptor } from '@/lib/test-factories';
import type { AssetListItem, SkillFunction } from '@/types/api';

/**
 * spec: redesign-asset-lifecycle D3/D4
 * 类别动态聚合、职能仅技能行且 >6 折叠、来源六值但 0 计数不显示、搜索与排序。
 */

const categories = [
  makeCategoryDescriptor({ code: 'skill', label: '技能', order: 20, external: true }),
  makeCategoryDescriptor({ code: 'rule', label: '规则', order: 30 }),
];

function item(overrides: Partial<AssetListItem> & { id: string }): AssetListItem {
  return {
    name: overrides.id,
    category: 'rule',
    hubPath: overrides.id,
    source: 'manual',
    lastModifiedAt: '2026-10-01T00:00:00.000Z',
    size: 100,
    distributions: [],
    functionCategory: null,
    origin: 'vault',
    distribution: null,
    diagnosis: { state: 'not_diagnosed', label: '未诊断', issueCount: null },
    ...overrides,
  };
}

function skill(id: string, fn: SkillFunction): AssetListItem {
  return item({ id, category: 'skill', functionCategory: fn });
}

function renderFilters(
  items: AssetListItem[],
  overrides: Partial<typeof DEFAULT_ASSET_LIST_FILTERS> = {},
  lockedCategory: string | null = null,
): { onChange: ReturnType<typeof vi.fn> } {
  const onChange = vi.fn();
  render(
    <AssetFilters
      items={items}
      categories={categories}
      filters={{ ...DEFAULT_ASSET_LIST_FILTERS, ...overrides }}
      lockedCategory={lockedCategory}
      onChange={onChange}
    />,
  );
  return { onChange };
}

describe('AssetFilters 类别与来源（D3）', () => {
  it('类别选项来自数据聚合，label 取声明源', () => {
    renderFilters([
      item({ id: 'rules/a.md', category: 'rule' }),
      skill('skills/a/SKILL.md', 'coding'),
    ]);
    const select = screen.getByLabelText('按类别筛选');
    expect(within(select).getByRole('option', { name: '规则' })).toBeInTheDocument();
    expect(within(select).getByRole('option', { name: '技能' })).toBeInTheDocument();
    expect(within(select).queryByRole('option', { name: 'MCP' })).not.toBeInTheDocument();
  });

  it('来源筛选覆盖六值标签，但计数为 0 的来源不渲染选项', () => {
    expect(Object.keys(ORIGIN_LABELS)).toEqual(ORIGIN_ORDER);
    expect(ORIGIN_LABELS).toEqual({
      vault: '我的资产箱',
      builtin: '内置',
      plugin: '插件',
      project: '项目',
      marketplace: '市场',
      unknown: '未知',
    });

    renderFilters([
      item({ id: 'rules/a.md', origin: 'vault' }),
      item({ id: 'rules/b.md', origin: 'plugin' }),
    ]);
    const select = screen.getByLabelText('按来源筛选');
    expect(within(select).getByRole('option', { name: '我的资产箱' })).toBeInTheDocument();
    expect(within(select).getByRole('option', { name: '插件' })).toBeInTheDocument();
    expect(within(select).queryByRole('option', { name: '内置' })).not.toBeInTheDocument();
    expect(within(select).queryByRole('option', { name: '市场' })).not.toBeInTheDocument();
  });

  it('URL 锁定类别时不重复给出类别下拉', () => {
    renderFilters([item({ id: 'rules/a.md' })], {}, 'rule');
    expect(screen.queryByLabelText('按类别筛选')).not.toBeInTheDocument();
  });
});

describe('AssetFilters 职能筛选（D3）', () => {
  it('没有技能行时不出现职能筛选', () => {
    renderFilters([item({ id: 'rules/a.md' })]);
    expect(screen.queryByRole('group', { name: '按职能筛选' })).not.toBeInTheDocument();
  });

  it('职能按数量降序，超过 6 个折叠为「更多」，展开后可见全部', () => {
    const items: AssetListItem[] = [
      skill('s1', 'coding'),
      skill('s2', 'coding'),
      skill('s3', 'coding'),
      skill('s4', 'coding'),
      skill('s5', 'coding'),
      skill('s6', 'writing'),
      skill('s7', 'writing'),
      skill('s8', 'writing'),
      skill('s9', 'writing'),
      skill('s10', 'browser'),
      skill('s11', 'browser'),
      skill('s12', 'browser'),
      skill('s13', 'data'),
      skill('s14', 'data'),
      skill('s15', 'devops'),
      skill('s16', 'devops'),
      skill('s17', 'ai-integration'),
      skill('s18', 'design'),
      skill('s19', 'research'),
    ];
    renderFilters(items);

    const group = screen.getByRole('group', { name: '按职能筛选' });
    expect(within(group).getByRole('button', { name: '编码开发' })).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: '文档写作' })).toBeInTheDocument();
    expect(within(group).queryByRole('button', { name: '设计创意' })).not.toBeInTheDocument();
    expect(within(group).queryByRole('button', { name: '研究调研' })).not.toBeInTheDocument();

    fireEvent.click(within(group).getByRole('button', { name: '更多' }));
    expect(within(group).getByRole('button', { name: '设计创意' })).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: '研究调研' })).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: '收起' })).toBeInTheDocument();
  });
});

describe('AssetFilters 搜索与排序（D4）', () => {
  it('搜索输入即时回调，排序可切更新时间倒序', () => {
    const { onChange } = renderFilters([item({ id: 'rules/a.md' })]);

    fireEvent.change(screen.getByPlaceholderText('搜索资产名称...'), {
      target: { value: '周报' },
    });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ search: '周报' }));

    fireEvent.change(screen.getByLabelText('排序方式'), {
      target: { value: 'updated' },
    });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ sort: 'updated' }));

    fireEvent.change(screen.getByLabelText('按类别筛选'), {
      target: { value: 'rule' },
    });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ category: 'rule' }));

    fireEvent.change(screen.getByLabelText('按来源筛选'), {
      target: { value: 'vault' },
    });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ origin: 'vault' }));
  });
});
