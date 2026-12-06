import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AssetTable } from './AssetTable';
import { makeCategoryDescriptor } from '@/lib/test-factories';
import type {
  AssetDistributionSummary,
  AssetListItem,
  SkillFunction,
} from '@/types/api';

/**
 * spec: redesign-asset-lifecycle D1
 * 表格列顺序、非技能行职能显示「—」、诊断角标三态。
 */

const categories = [
  makeCategoryDescriptor({ code: 'skill', label: '技能', order: 20, external: true }),
  makeCategoryDescriptor({ code: 'rule', label: '规则', order: 30 }),
];

function diagnosis(
  state: AssetListItem['diagnosis']['state'],
  label: string,
  issueCount: number | null,
): AssetListItem['diagnosis'] {
  return { state, label, issueCount };
}

function distribution(synced: number, total: number): AssetDistributionSummary {
  return {
    synced,
    total,
    partial: false,
    tools: Array.from({ length: total }, (_, index) => ({
      toolId: `tool-${index}`,
      toolName: `工具 ${index}`,
      synced: index < synced,
      reason: index < synced ? null : 'not_selected',
    })),
  };
}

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
    diagnosis: diagnosis('not_diagnosed', '未诊断', null),
    ...overrides,
  };
}

function skillItem(id: string, fn: SkillFunction): AssetListItem {
  return item({
    id,
    name: id,
    category: 'skill',
    functionCategory: fn,
    origin: 'builtin',
    diagnosis: diagnosis('ok', '正常', 0),
  });
}

function renderTable(items: AssetListItem[], onSelect = vi.fn()): ReturnType<typeof render> & {
  onSelect: typeof onSelect;
} {
  render(
    <AssetTable
      items={items}
      categories={categories}
      selectedId={null}
      onSelect={onSelect}
    />,
  );
  return { onSelect } as ReturnType<typeof render> & { onSelect: typeof onSelect };
}

describe('AssetTable 列与单元格（D1）', () => {
  it('列顺序固定为 名称/类别/职能/来源/分布/更新时间/诊断', () => {
    renderTable([item({ id: 'rules/demo.md', name: '示例规则' })]);
    const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent);
    expect(headers).toEqual(['名称', '类别', '职能', '来源', '分发到', '更新时间', '诊断']);
  });

  it('非技能行职能显示「—」，技能行显示九类标签', () => {
    renderTable([
      item({ id: 'rules/demo.md', name: '示例规则' }),
      skillItem('skills/weekly/SKILL.md', 'coding'),
    ]);

    const ruleRow = screen.getByTestId('asset-row-rules/demo.md');
    const skillRow = screen.getByTestId('asset-row-skills/weekly/SKILL.md');
    expect(within(ruleRow).getAllByRole('cell')[2]).toHaveTextContent('—');
    expect(within(ruleRow).getAllByRole('cell')[2]).not.toHaveTextContent('编码开发');
    expect(within(skillRow).getAllByRole('cell')[2]).toHaveTextContent('编码开发');
  });

  it('来源列使用六值中文标签，分发到列显示已同步/总数', () => {
    renderTable([
      item({ id: 'rules/demo.md', origin: 'plugin', distribution: distribution(2, 3) }),
    ]);
    const cells = within(screen.getByTestId('asset-row-rules/demo.md')).getAllByRole('cell');
    expect(cells[3]).toHaveTextContent('插件');
    expect(cells[4]).toHaveTextContent('2/3');
  });

  it('分发不可用时显示「—」，不编造 0/0', () => {
    renderTable([item({ id: 'rules/demo.md', distribution: null })]);
    const cells = within(screen.getByTestId('asset-row-rules/demo.md')).getAllByRole('cell');
    expect(cells[4]).toHaveTextContent('—');
    expect(cells[4]).not.toHaveTextContent('0/0');
  });

  it('诊断列呈现 正常 / 未诊断 / 问题数 三态', () => {
    renderTable([
      item({ id: 'rules/ok.md', diagnosis: diagnosis('ok', '正常', 0) }),
      item({ id: 'rules/new.md', diagnosis: diagnosis('not_diagnosed', '未诊断', null) }),
      item({ id: 'rules/bad.md', diagnosis: diagnosis('issues', '2 项问题', 2) }),
    ]);

    expect(within(screen.getByTestId('asset-row-rules/ok.md')).getAllByRole('cell')[6])
      .toHaveTextContent('正常');
    expect(within(screen.getByTestId('asset-row-rules/new.md')).getAllByRole('cell')[6])
      .toHaveTextContent('未诊断');
    expect(within(screen.getByTestId('asset-row-rules/bad.md')).getAllByRole('cell')[6])
      .toHaveTextContent('2 项问题');
  });
});

describe('AssetTable 行交互（D6 前半）', () => {
  it('点击行与键盘 Enter 都能触发选择', async () => {
    const onSelect = vi.fn();
    renderTable([item({ id: 'rules/demo.md', name: '示例规则' })], onSelect);
    const row = screen.getByTestId('asset-row-rules/demo.md');

    await userEvent.click(row);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'rules/demo.md' }));

    fireEvent.keyDown(row, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it('选中行带 aria-selected，便于抽屉高亮对应项', () => {
    const { rerender } = render(
      <AssetTable
        items={[item({ id: 'rules/demo.md' })]}
        categories={categories}
        selectedId="rules/demo.md"
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByTestId('asset-row-rules/demo.md')).toHaveAttribute('aria-selected', 'true');

    rerender(
      <AssetTable
        items={[item({ id: 'rules/demo.md' })]}
        categories={categories}
        selectedId={null}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByTestId('asset-row-rules/demo.md')).toHaveAttribute('aria-selected', 'false');
  });
});
