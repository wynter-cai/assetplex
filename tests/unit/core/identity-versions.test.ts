/**
 * 身份版本存储（redesign-identity-workbench T2）
 *
 * spec: specs/identity-workbench.spec.md Scenario 5.3（回退生成新版本）/ 5.4（保留策略）；
 * api-contract：版本号单调递增、append-only、回退不覆盖历史。
 * 全部内存文件系统：不碰真实 Hub，也不依赖执行顺序。
 */

import { describe, it, expect } from 'vitest';
import {
  DEFAULT_VERSION_RETAIN,
  InvalidVersionError,
  listIdentityVersions,
  readIdentityVersion,
  removeIdentityVersion,
  saveIdentityVersion,
  type VersionFs,
} from '../../../src/core/identity-versions.js';

interface MemFs extends VersionFs {
  files: Map<string, string>;
}

function memFs(seed: Record<string, string> = {}): MemFs {
  const files = new Map(Object.entries(seed));
  return {
    files,
    readText: (path) => files.get(path) ?? null,
    writeText: (path, content) => {
      files.set(path, content);
    },
    listDirs: () => {
      const dirs = new Set<string>();
      for (const key of files.keys()) {
        const dir = key.split('/')[0];
        if (dir !== undefined && dir !== '') dirs.add(dir);
      }
      return Array.from(dirs);
    },
    removeDir: (path) => {
      for (const key of Array.from(files.keys())) {
        if (key.startsWith(`${path}/`)) files.delete(key);
      }
    },
  };
}

const NOW = '2026-11-21T10:00:00.000Z';

describe('版本追加（Scenario 5.3）', () => {
  it('首次保存生成 v1，并落 meta 与正文', () => {
    const fs = memFs();
    const saved = saveIdentityVersion(fs, { content: '# 身份\n我是谁', origin: 'manual', summary: '手动编辑', now: NOW });

    expect(saved).toMatchObject({ version: 1, origin: 'manual', summary: '手动编辑', chars: 8 });
    expect(fs.files.get('1/content.md')).toBe('# 身份\n我是谁');
    expect(JSON.parse(fs.files.get('1/meta.json') ?? '{}')).toMatchObject({
      version: 1,
      createdAt: NOW,
      origin: 'manual',
      chars: 8,
    });
  });

  it('追加保存生成 v2，v1 原样保留', () => {
    const fs = memFs();
    saveIdentityVersion(fs, { content: 'v1', origin: 'manual', summary: '手动编辑', now: NOW });
    const v2 = saveIdentityVersion(fs, { content: 'v2', origin: 'manual', summary: '手动编辑', now: NOW });

    expect(v2.version).toBe(2);
    expect(fs.files.get('1/content.md')).toBe('v1');
    expect(listIdentityVersions(fs).map((item) => item.version)).toEqual([2, 1]);
  });

  it('回退 v1 生成 v3，v1/v2 仍在，并记录 restoredFrom', () => {
    const fs = memFs();
    saveIdentityVersion(fs, { content: 'v1', origin: 'manual', summary: '手动编辑', now: NOW });
    saveIdentityVersion(fs, { content: 'v2', origin: 'manual', summary: '手动编辑', now: NOW });
    const v3 = saveIdentityVersion(fs, {
      content: 'v1',
      origin: 'restore',
      summary: '回退自 v1',
      restoredFrom: 1,
      now: NOW,
    });

    expect(v3).toMatchObject({ version: 3, origin: 'restore', restoredFrom: 1 });
    expect(listIdentityVersions(fs).map((item) => item.version)).toEqual([3, 2, 1]);
    expect(readIdentityVersion(fs, 1)?.content).toBe('v1');
  });
});

describe('保留策略（Scenario 5.4）', () => {
  it('超过保留上限只清理最旧版本，当前版本始终保留', () => {
    const fs = memFs();
    for (let i = 1; i <= 4; i += 1) {
      saveIdentityVersion(fs, { content: `v${i}`, origin: 'manual', summary: '手动编辑', now: NOW, retain: 2 });
    }
    const versions = listIdentityVersions(fs);
    expect(versions.map((item) => item.version)).toEqual([4, 3]);
    expect(fs.files.has('1/content.md')).toBe(false);
    expect(readIdentityVersion(fs, 4)?.content).toBe('v4');
  });

  it('默认保留上限透出给列表页说明', () => {
    expect(DEFAULT_VERSION_RETAIN).toBe(20);
  });
});

describe('非法输入与路径守卫', () => {
  it('读取非法版本号（0 / 负数 / 小数）直接拒绝', () => {
    const fs = memFs();
    for (const bad of [0, -1, 1.5, Number.NaN]) {
      expect(() => readIdentityVersion(fs, bad)).toThrow(InvalidVersionError);
    }
  });

  it('版本目录名出现路径穿越时不被枚举、不可读取', () => {
    const fs = memFs({
      '../evil/content.md': 'x',
      '../evil/meta.json': JSON.stringify({ version: 1, createdAt: NOW, origin: 'manual', summary: 'x', chars: 1 }),
      '1/content.md': 'ok',
      '1/meta.json': JSON.stringify({ version: 1, createdAt: NOW, origin: 'manual', summary: 'ok', chars: 2 }),
    });
    expect(listIdentityVersions(fs).map((item) => item.version)).toEqual([1]);
    expect(readIdentityVersion(fs, 2)).toBeNull();
  });

  it('meta 与目录版本号不一致时按损坏处理返回 null', () => {
    const fs = memFs({
      '1/content.md': 'x',
      '1/meta.json': JSON.stringify({ version: 9, createdAt: NOW, origin: 'manual', summary: 'x', chars: 1 }),
    });
    expect(readIdentityVersion(fs, 1)).toBeNull();
  });

  it('删除非法版本号拒绝；删除不存在的合法版本返回 false', () => {
    const fs = memFs();
    expect(() => removeIdentityVersion(fs, 0)).toThrow(InvalidVersionError);
    expect(removeIdentityVersion(fs, 3)).toBe(false);
  });
});
