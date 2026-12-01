/**
 * 资产版本管理测试（redesign-asset-lifecycle T18）
 *
 * spec: asset-lifecycle.spec.md G3 / I2 —— 整文件快照、保留上限、
 * 回退前自动把当前内容存为新版本、回退后可再次回退（回退链）。
 * 全依赖注入：内存版本目录，不碰真实 Hub。
 */

import { describe, it, expect } from 'vitest';
import {
  ASSET_VERSION_RETAIN,
  encodeAssetVersionKey,
  listAssetVersions,
  readAssetVersion,
  snapshotAssetVersion,
  restoreAssetVersion,
  AssetVersionNotFoundError,
  AssetCurrentMissingError,
  InvalidAssetVersionError,
  type AssetVersionFs,
} from '../../../src/core/asset-version.js';

const NOW = '2026-12-01T12:00:00.000Z';

/** 内存实现：路径相对版本根，`/` 分隔（key/version/{meta.json|content}） */
function memFs(): AssetVersionFs & { files: Map<string, string> } {
  const files = new Map<string, string>();
  return {
    files,
    readText: (path) => files.get(path) ?? null,
    writeText: (path, content) => {
      files.set(path, content);
    },
    listDirs: (path) => {
      const prefix = path === '' ? '' : `${path}/`;
      const names = new Set<string>();
      for (const key of files.keys()) {
        if (!key.startsWith(prefix)) continue;
        const rest = key.slice(prefix.length);
        const head = rest.split('/')[0];
        if (head !== undefined && head !== '') names.add(head);
      }
      return Array.from(names);
    },
    removeDir: (path) => {
      for (const key of Array.from(files.keys())) {
        if (key === path || key.startsWith(`${path}/`)) files.delete(key);
      }
    },
  };
}

function snap(
  fs: AssetVersionFs,
  path: string,
  content: string,
  retain?: number,
): ReturnType<typeof snapshotAssetVersion> {
  return snapshotAssetVersion(fs, {
    hubRelativePath: path,
    content,
    origin: 'diagnosis-apply',
    summary: '诊断应用前自动留版',
    now: NOW,
    ...(retain === undefined ? {} : { retain }),
  });
}

describe('asset-version 整文件快照（G3）', () => {
  it('首次快照生成 v1，meta 含来源、摘要、字数与时间，内容可回读', () => {
    const fs = memFs();
    const saved = snap(fs, 'rules/demo.md', '第一条规则\n');

    expect(saved.version).toBe(1);
    expect(saved.origin).toBe('diagnosis-apply');
    expect(saved.summary).toBe('诊断应用前自动留版');
    expect(saved.chars).toBe('第一条规则\n'.length);
    expect(saved.createdAt).toBe(NOW);
    expect(readAssetVersion(fs, 'rules/demo.md', 1)?.content).toBe('第一条规则\n');
  });

  it('再次快照版本号递增；快照存的是传入内容而非事后文件内容', () => {
    const fs = memFs();
    snap(fs, 'rules/demo.md', '旧版\n');
    const second = snap(fs, 'rules/demo.md', '新版\n');
    expect(second.version).toBe(2);
    expect(readAssetVersion(fs, 'rules/demo.md', 2)?.content).toBe('新版\n');
  });

  it('版本列表倒序（最新在前）；不同资产的版本互相隔离', () => {
    const fs = memFs();
    snap(fs, 'rules/demo.md', 'A1\n');
    snap(fs, 'rules/demo.md', 'A2\n');
    snap(fs, 'skills/demo/SKILL.md', 'B1\n');

    const versionsA = listAssetVersions(fs, 'rules/demo.md');
    expect(versionsA.map((v) => v.version)).toEqual([2, 1]);
    expect(listAssetVersions(fs, 'skills/demo/SKILL.md').map((v) => v.version)).toEqual([1]);
    expect(listAssetVersions(fs, 'rules/missing.md')).toEqual([]);
  });

  it('保留上限：超出 retain 时最旧版本被清理，缺省 ASSET_VERSION_RETAIN', () => {
    const fsCustom = memFs();
    snap(fsCustom, 'rules/demo.md', 'v1\n', 2);
    snap(fsCustom, 'rules/demo.md', 'v2\n', 2);
    snap(fsCustom, 'rules/demo.md', 'v3\n', 2);
    expect(listAssetVersions(fsCustom, 'rules/demo.md').map((v) => v.version)).toEqual([3, 2]);
    expect(readAssetVersion(fsCustom, 'rules/demo.md', 1)).toBeNull();

    const fsDefault = memFs();
    for (let i = 1; i <= ASSET_VERSION_RETAIN + 1; i += 1) snap(fsDefault, 'rules/demo.md', `v${i}\n`);
    const versions = listAssetVersions(fsDefault, 'rules/demo.md');
    expect(versions).toHaveLength(ASSET_VERSION_RETAIN);
    expect(versions[0]?.version).toBe(ASSET_VERSION_RETAIN + 1);
    expect(readAssetVersion(fsDefault, 'rules/demo.md', 1)).toBeNull();
  });

  it('key 编码：同一资产路径编码稳定，目录名不含路径分隔符', () => {
    const key = encodeAssetVersionKey('skills/demo/SKILL.md');
    expect(key).toBe(encodeAssetVersionKey('skills/demo/SKILL.md'));
    expect(key).not.toContain('/');
    expect(key).not.toContain('\\');
    expect(key.length).toBeGreaterThan(0);
    expect(encodeAssetVersionKey('skills/other/SKILL.md')).not.toBe(key);
  });

  it('空路径拒绝快照；fs 写失败时异常向上抛（调用方据此中止写入）', () => {
    const fs = memFs();
    expect(() =>
      snapshotAssetVersion(fs, {
        hubRelativePath: '',
        content: 'x',
        origin: 'diagnosis-apply',
        summary: 's',
        now: NOW,
      }),
    ).toThrow();

    const broken: AssetVersionFs = {
      ...fs,
      writeText: () => {
        throw new Error('disk full');
      },
    };
    expect(() => snap(broken, 'rules/demo.md', 'x')).toThrow('disk full');
  });
});

describe('asset-version 回退（I2）', () => {
  it('回退链：当前内容先存为新版本（origin=restore + restoredFrom），再写入所选版本', () => {
    const fs = memFs();
    snap(fs, 'rules/demo.md', 'A\n');
    snap(fs, 'rules/demo.md', 'B\n');
    const hub = { content: 'B\n' };

    const result = restoreAssetVersion(
      fs,
      { hubRelativePath: 'rules/demo.md', version: 1, now: NOW },
      { readCurrent: () => hub.content, write: (c) => (hub.content = c) },
    );

    expect(hub.content).toBe('A\n');
    expect(result.restoredFrom).toBe(1);
    expect(result.content).toBe('A\n');
    const restored = readAssetVersion(fs, 'rules/demo.md', 3);
    expect(restored?.content).toBe('B\n');
    expect(restored?.version.origin).toBe('restore');
    expect(restored?.version.restoredFrom).toBe(1);
    expect(restored?.version.summary).toContain('v1');
  });

  it('连续回退：回退后可再次回退到另一版本，每次都先留当前版', () => {
    const fs = memFs();
    snap(fs, 'rules/demo.md', 'A\n');
    snap(fs, 'rules/demo.md', 'B\n');
    const hub = { content: 'B\n' };
    const ports = { readCurrent: () => hub.content, write: (c: string) => (hub.content = c) };

    restoreAssetVersion(fs, { hubRelativePath: 'rules/demo.md', version: 1, now: NOW }, ports);
    expect(hub.content).toBe('A\n');
    restoreAssetVersion(fs, { hubRelativePath: 'rules/demo.md', version: 2, now: NOW }, ports);
    expect(hub.content).toBe('B\n');

    const versions = listAssetVersions(fs, 'rules/demo.md');
    expect(versions.map((v) => v.version)).toEqual([4, 3, 2, 1]);
    expect(readAssetVersion(fs, 'rules/demo.md', 4)?.version.restoredFrom).toBe(2);
    expect(readAssetVersion(fs, 'rules/demo.md', 4)?.content).toBe('A\n');
  });

  it('目标版本不存在：抛 AssetVersionNotFoundError，不写库也不留版本', () => {
    const fs = memFs();
    snap(fs, 'rules/demo.md', 'A\n');
    const hub = { content: 'A\n' };
    let writes = 0;
    expect(() =>
      restoreAssetVersion(
        fs,
        { hubRelativePath: 'rules/demo.md', version: 9, now: NOW },
        { readCurrent: () => hub.content, write: () => (writes += 1) },
      ),
    ).toThrow(AssetVersionNotFoundError);
    expect(writes).toBe(0);
    expect(listAssetVersions(fs, 'rules/demo.md')).toHaveLength(1);
  });

  it('非法版本号抛 InvalidAssetVersionError；当前文件读不到抛 AssetCurrentMissingError 且不留版', () => {
    const fs = memFs();
    snap(fs, 'rules/demo.md', 'A\n');
    const hub = { content: 'A\n' };
    const ports = { readCurrent: () => hub.content, write: (c: string) => (hub.content = c) };
    expect(() =>
      restoreAssetVersion(fs, { hubRelativePath: 'rules/demo.md', version: 0, now: NOW }, ports),
    ).toThrow(InvalidAssetVersionError);

    expect(() =>
      restoreAssetVersion(
        fs,
        { hubRelativePath: 'rules/demo.md', version: 1, now: NOW },
        { readCurrent: () => null, write: ports.write },
      ),
    ).toThrow(AssetCurrentMissingError);
    expect(listAssetVersions(fs, 'rules/demo.md')).toHaveLength(1);
  });
});
