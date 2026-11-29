/**
 * 行级文本对比（身份档案采纳建议后展示变更用）
 *
 * 纯函数、无依赖：返回按顺序排列的 same / add / del 行，供界面渲染 unified diff。
 */

export type DiffLineType = 'same' | 'add' | 'del';

export interface DiffLine {
  type: DiffLineType;
  text: string;
}

/** 计算两份文本的行级差异（LCS） */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  const m = a.length;
  const n = b.length;
  const table: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      table[i][j] =
        a[i] === b[j] ? (table[i + 1][j + 1] + 1) : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i] });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      out.push({ type: 'del', text: a[i] });
      i += 1;
    } else {
      out.push({ type: 'add', text: b[j] });
      j += 1;
    }
  }
  while (i < m) {
    out.push({ type: 'del', text: a[i] });
    i += 1;
  }
  while (j < n) {
    out.push({ type: 'add', text: b[j] });
    j += 1;
  }
  return out;
}

/** 变更行数统计（只算新增与删除） */
export function diffSummary(lines: DiffLine[]): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const line of lines) {
    if (line.type === 'add') added += 1;
    if (line.type === 'del') removed += 1;
  }
  return { added, removed };
}
