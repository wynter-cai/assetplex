import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AssetDetailContent } from './AssetDetailContent';

/**
 * spec: refine-asset-view-detail —— 详情左栏正文区
 * 阅读态渲染 Markdown、隐藏 frontmatter；阅读/源码切换；顶部展示文件名与千分位字数；
 * 只有正文区滚动，顶部行固定在滚动容器之外。
 */

const PLAIN = '## 何时使用\n\n- 写周报';

const WITH_FRONTMATTER = ['---', 'name: 周报助手', '---', '', '## 何时使用', '', '- 写周报'].join('\n');

const LONG = `${WITH_FRONTMATTER}\n\n${'说明'.repeat(6000)}`;

function renderContent(content: string, fileName = 'SKILL.md'): HTMLElement {
  const { container } = render(<AssetDetailContent content={content} fileName={fileName} />);
  return container;
}

describe('AssetDetailContent 阅读态', () => {
  it('把 Markdown 渲染成标题与列表，不出现 ## 字面量', () => {
    renderContent(PLAIN);

    expect(screen.getByRole('heading', { name: '何时使用' })).toBeInTheDocument();
    expect(screen.getByText('写周报')).toBeInTheDocument();
    expect(screen.queryByText(/##\s*何时使用/)).not.toBeInTheDocument();
  });

  it('不显示 frontmatter', () => {
    renderContent(WITH_FRONTMATTER);

    expect(screen.queryByText(/name: 周报助手/)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '何时使用' })).toBeInTheDocument();
  });
});

describe('AssetDetailContent 阅读/源码切换', () => {
  it('默认为阅读态，点「源码」后 aria-pressed 反转并显示等宽原文', async () => {
    const container = renderContent(WITH_FRONTMATTER);
    const read = screen.getByRole('button', { name: '阅读' });
    const source = screen.getByRole('button', { name: '源码' });

    expect(read).toHaveAttribute('aria-pressed', 'true');
    expect(source).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('group', { name: '阅读方式' })).toBeInTheDocument();

    await userEvent.click(source);

    expect(read).toHaveAttribute('aria-pressed', 'false');
    expect(source).toHaveAttribute('aria-pressed', 'true');

    const pre = container.querySelector('pre');
    expect(pre).not.toBeNull();
    expect(pre?.className).toContain('font-mono');
    expect(pre?.textContent).toBe(WITH_FRONTMATTER);
  });

  it('源码态显示未剥离的原文', async () => {
    renderContent(WITH_FRONTMATTER);

    await userEvent.click(screen.getByRole('button', { name: '源码' }));

    expect(screen.getByText(/name: 周报助手/)).toBeInTheDocument();
  });
});

describe('AssetDetailContent 顶部信息行', () => {
  it('显示文件名与千分位字数，且顶部行不在滚动容器内', () => {
    const container = renderContent(LONG, 'SKILL.md');
    const expected = `SKILL.md · ${LONG.length.toLocaleString('zh-CN')} 字`;

    expect(LONG.length).toBeGreaterThan(9999);
    expect(screen.getByText(expected)).toBeInTheDocument();
    expect(expected).toMatch(/\d{1,3}(,\d{3})+/);

    const bodyText = screen.getByText(/^说明+/);
    const scroller = bodyText.closest('.overflow-y-auto');
    expect(scroller).not.toBeNull();
    expect(scroller).toHaveClass('min-h-0', 'flex-1');

    // 顶部那一行（切换按钮 + 文件名/字数）不参与滚动
    expect(scroller?.contains(screen.getByRole('group', { name: '阅读方式' }))).toBe(false);
    expect(scroller?.contains(screen.getByText(expected))).toBe(false);

    expect(container.querySelector('.flex-col')).not.toBeNull();
  });
});
