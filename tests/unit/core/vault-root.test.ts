import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  changeVaultRoot,
  getVaultRootInfo,
  registerVaultRootIfNeeded,
  VaultRootError,
} from '../../../src/core/vault-root.js';
import {
  getHubRoot,
  readVaultRootPointer,
  resetHubRootCache,
  writeVaultRootPointer,
} from '../../../src/utils/paths.js';

/** 断言抛出指定 code 的 VaultRootError */
function expectVaultError(fn: () => void, code: string): void {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(VaultRootError);
    expect((err as VaultRootError).code).toBe(code);
    return;
  }
  throw new Error(`期望抛出 ${code}，实际没有抛错`);
}

describe('vault-root', () => {
  let tempDir: string;
  let currentRoot: string;
  let originalAssetPlexDir: string | undefined;
  let originalPointer: string | undefined;

  beforeEach(() => {
    originalAssetPlexDir = process.env.ASSETPLEX_DIR;
    originalPointer = process.env.ASSETPLEX_ROOT_POINTER;
    tempDir = mkdtempSync(join(tmpdir(), 'assetplex-vaultroot-'));
    process.env.ASSETPLEX_ROOT_POINTER = join(tempDir, 'vault-root.json');
    delete process.env.ASSETPLEX_DIR;
    currentRoot = join(tempDir, 'current');
    mkdirSync(join(currentRoot, 'skills'), { recursive: true });
    writeFileSync(join(currentRoot, 'skills', 'a.md'), '# a', 'utf-8');
    writeFileSync(join(currentRoot, 'hub.toml'), '[hub]\nversion = "1.0"\n', 'utf-8');
    writeVaultRootPointer(currentRoot);
    resetHubRootCache();
  });

  afterEach(() => {
    if (originalAssetPlexDir === undefined) delete process.env.ASSETPLEX_DIR;
    else process.env.ASSETPLEX_DIR = originalAssetPlexDir;
    if (originalPointer === undefined) delete process.env.ASSETPLEX_ROOT_POINTER;
    else process.env.ASSETPLEX_ROOT_POINTER = originalPointer;
    resetHubRootCache();
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('getVaultRootInfo', () => {
    it('汇报当前根目录、来源与资产文件数', () => {
      const info = getVaultRootInfo();
      expect(info.root).toBe(resolve(currentRoot));
      expect(info.source).toBe('pointer');
      expect(info.envLocked).toBe(false);
      expect(info.isVault).toBe(true);
      expect(info.assetFileCount).toBe(1);
    });

    it('环境变量锁定时标记 envLocked', () => {
      process.env.ASSETPLEX_DIR = currentRoot;
      resetHubRootCache();
      expect(getVaultRootInfo().envLocked).toBe(true);
    });
  });

  describe('changeVaultRoot', () => {
    it('迁移：复制现有资产到新位置并写入指针，原目录保留', () => {
      const target = join(tempDir, 'new-vault');
      const result = changeVaultRoot({ path: target, migrate: true });

      expect(result.copiedFiles).toBeGreaterThanOrEqual(1);
      expect(result.adoptedExisting).toBe(false);
      expect(existsSync(join(target, 'skills', 'a.md'))).toBe(true);
      expect(existsSync(join(currentRoot, 'skills', 'a.md'))).toBe(true);
      expect(readVaultRootPointer()).toBe(resolve(target));
      expect(getHubRoot()).toBe(resolve(target));
      // 新库补齐骨架
      expect(existsSync(join(target, 'rules'))).toBe(true);
    });

    it('不迁移：只建骨架并切换指向，旧库不被复制', () => {
      const target = join(tempDir, 'fresh-vault');
      const result = changeVaultRoot({ path: target, migrate: false });

      expect(result.copiedFiles).toBe(0);
      expect(existsSync(join(target, 'skills', 'a.md'))).toBe(false);
      expect(getHubRoot()).toBe(resolve(target));
    });

    it('接管已有资产库：目标含 hub.toml 时直接切换', () => {
      const target = join(tempDir, 'existing-vault');
      mkdirSync(target, { recursive: true });
      writeFileSync(join(target, 'hub.toml'), '[hub]\nversion = "1.0"\n', 'utf-8');

      const result = changeVaultRoot({ path: target, migrate: true });
      expect(result.adoptedExisting).toBe(true);
      expect(result.copiedFiles).toBe(0);
      expect(getHubRoot()).toBe(resolve(target));
    });

    it('目标非空且不是资产库时拒绝', () => {
      const target = join(tempDir, 'random-dir');
      mkdirSync(target, { recursive: true });
      writeFileSync(join(target, 'whatever.txt'), 'x', 'utf-8');

      expectVaultError(() => changeVaultRoot({ path: target, migrate: true }), 'TARGET_NOT_EMPTY');
      // 指针不变
      expect(getHubRoot()).toBe(resolve(currentRoot));
    });

    it('相对路径被拒绝', () => {
      expectVaultError(() => changeVaultRoot({ path: 'relative/dir', migrate: false }), 'INVALID_PATH');
    });

    it('空路径被拒绝', () => {
      expectVaultError(() => changeVaultRoot({ path: '   ', migrate: false }), 'INVALID_PATH');
    });

    it('当前库自身被拒绝', () => {
      expectVaultError(() => changeVaultRoot({ path: currentRoot, migrate: false }), 'SAME_PATH');
    });

    it('当前库的子目录或父目录被拒绝', () => {
      expectVaultError(
        () => changeVaultRoot({ path: join(currentRoot, 'nested'), migrate: false }),
        'NESTED_PATH',
      );
      expectVaultError(() => changeVaultRoot({ path: tempDir, migrate: false }), 'NESTED_PATH');
    });

    it('环境变量锁定时拒绝修改', () => {
      process.env.ASSETPLEX_DIR = currentRoot;
      resetHubRootCache();
      expectVaultError(
        () => changeVaultRoot({ path: join(tempDir, 'other'), migrate: false }),
        'ENV_LOCKED',
      );
    });

    it('目标路径是文件时拒绝', () => {
      const target = join(tempDir, 'a-file');
      writeFileSync(target, 'x', 'utf-8');
      expectVaultError(() => changeVaultRoot({ path: target, migrate: false }), 'TARGET_IS_FILE');
    });
  });

  describe('registerVaultRootIfNeeded', () => {
    it('已有指针时不动指针文件', () => {
      const before = readFileSync(join(tempDir, 'vault-root.json'), 'utf-8');
      registerVaultRootIfNeeded();
      const after = readFileSync(join(tempDir, 'vault-root.json'), 'utf-8');
      expect(after).toBe(before);
    });
  });
});
