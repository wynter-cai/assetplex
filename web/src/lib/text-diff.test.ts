/**
 * 行级 diff 单测（采纳建议后的变更展示）
 */

import { describe, expect, it } from 'vitest';
import { diffLines, diffSummary } from './text-diff';

describe('diffLines', () => {
  it('相同文本全部为 same，统计为 0/0', () => {
    const lines = diffLines('a\nb', 'a\nb');
    expect(lines.map((line) => line.type)).toEqual(['same', 'same']);
    expect(diffSummary(lines)).toEqual({ added: 0, removed: 0 });
  });

  it('改写一行：一删一增，其余保持 same', () => {
    const lines = diffLines('a\nb\nc', 'a\nB\nc');
    expect(lines.map((line) => line.type)).toEqual(['same', 'del', 'add', 'same']);
    expect(diffSummary(lines)).toEqual({ added: 1, removed: 1 });
  });

  it('新增与删除行分别计数', () => {
    const lines = diffLines('a\nc', 'a\nb\nc\nd');
    expect(diffSummary(lines)).toEqual({ added: 2, removed: 0 });
    expect(lines.filter((line) => line.type === 'add').map((line) => line.text)).toEqual(['b', 'd']);
  });

  it('空文本不抛错', () => {
    expect(() => diffLines('', '')).not.toThrow();
  });
});
