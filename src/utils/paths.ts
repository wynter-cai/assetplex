/**
 * 路径工具：处理 ~ 展开、跨平台路径、资产库根目录解析
 *
 * 资产库根目录（Hub root）解析优先级：
 * 1. `ASSETPLEX_DIR` 环境变量（脚本 / CI 显式指定，最高优先级）
 * 2. 指针文件 `~/.assetplex/vault-root.json`（用户在设置页切换位置后写入）
 * 3. 智能默认：Windows 优先非系统盘 `<盘符>:\AssetPlex` > 安装目录 `AssetPlexData` > home
 * 4. 兜底 `~/.assetplex`
 *
 * 指针文件本身只有几十字节，必须放在固定位置，因此仍留在 `~/.assetplex`；
 * 资产内容本身可以指向任意盘。
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync, accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, normalize, dirname } from 'node:path';

/** 指针文件名（位于默认目录内） */
export const VAULT_ROOT_POINTER_FILE = 'vault-root.json';

/** 默认资产库目录（历史默认值，也是指针文件所在目录） */
export const DEFAULT_HUB_DIR = '~/.assetplex';

/** 根目录来源 */
export type VaultRootSource =
  | 'env'
  | 'pointer'
  | 'auto-existing'
  | 'auto-non-system-drive'
  | 'auto-install-dir'
  | 'home';

/** 根目录解析结果 */
export interface VaultRootResolution {
  root: string;
  source: VaultRootSource;
}

let cachedResolution: VaultRootResolution | null = null;

/**
 * 展开 ~ 为 home 目录
 */
export function expandHome(filepath: string): string {
  if (!filepath) return filepath;
  if (filepath === '~') return homedir();
  if (filepath.startsWith('~/') || filepath.startsWith('~\\')) {
    return resolve(homedir(), filepath.slice(2));
  }
  if (filepath.startsWith('~')) {
    // ~username 形式（Windows 不支持，直接返回原值）
    return filepath;
  }
  return normalize(filepath);
}

/** 指针文件绝对路径（测试可用 ASSETPLEX_ROOT_POINTER 隔离） */
export function resolveVaultRootPointerPath(): string {
  const override = process.env.ASSETPLEX_ROOT_POINTER;
  if (override && override.trim() !== '') return expandHome(override);
  return resolve(expandHome(DEFAULT_HUB_DIR), VAULT_ROOT_POINTER_FILE);
}

/** 读取指针文件中的根目录；不存在或格式非法返回 null */
export function readVaultRootPointer(): string | null {
  try {
    const raw = readFileSync(resolveVaultRootPointerPath(), 'utf-8');
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const root = (parsed as { root?: unknown }).root;
    if (typeof root !== 'string' || root.trim() === '') return null;
    return expandHome(root.trim());
  } catch {
    return null;
  }
}

/** 写入指针文件并让根目录缓存失效 */
export function writeVaultRootPointer(root: string): void {
  const file = resolveVaultRootPointerPath();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ root: expandHome(root) }, null, 2), 'utf-8');
  resetHubRootCache();
}

/** 目录是否可作为资产库落盘（存在则可写，不存在则父目录可写） */
function canUseDirectory(dir: string): boolean {
  try {
    if (existsSync(dir)) {
      accessSync(dir, constants.W_OK);
      return true;
    }
    accessSync(dirname(dir), constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** 非系统盘上的首选位置（Windows 才有；无可用盘返回 null） */
export function pickPreferredNonSystemRoot(): VaultRootResolution | null {
  if (process.platform !== 'win32') return null;
  // 跳过 A/B（软驱）与 C（系统盘），按盘符顺序取第一个可写的非系统盘
  for (const letter of 'defghijklmnopqrstuvwxyz') {
    const driveRoot = `${letter.toUpperCase()}:\\`;
    if (!existsSync(driveRoot)) continue;
    const candidate = resolve(driveRoot, 'AssetPlex');
    if (canUseDirectory(candidate)) return { root: candidate, source: 'auto-non-system-drive' };
  }
  return null;
}

/** 智能默认根目录：新装用户首次使用时的位置 */
export function pickDefaultVaultRoot(): VaultRootResolution {
  const legacy = expandHome(DEFAULT_HUB_DIR);
  if (existsSync(legacy)) return { root: legacy, source: 'auto-existing' };

  const nonSystem = pickPreferredNonSystemRoot();
  if (nonSystem !== null) return nonSystem;

  // 安装目录兜底只对 Windows 有意义；Linux/macOS 的 home 已是常规数据位置
  if (process.platform === 'win32') {
    const installData = resolve(dirname(process.execPath), 'AssetPlexData');
    if (canUseDirectory(installData)) return { root: installData, source: 'auto-install-dir' };
  }

  return { root: legacy, source: 'home' };
}

/**
 * 解析资产库根目录及来源。
 * 环境变量每次现读（测试可随时切换）；指针与智能默认结果缓存在模块内，
 * 通过 writeVaultRootPointer / resetHubRootCache 刷新。
 */
export function describeHubRoot(): VaultRootResolution {
  const fromEnv = process.env.ASSETPLEX_DIR;
  if (fromEnv && fromEnv.trim() !== '') {
    return { root: expandHome(fromEnv.trim()), source: 'env' };
  }

  if (cachedResolution === null) {
    const pointer = readVaultRootPointer();
    cachedResolution = pointer !== null ? { root: pointer, source: 'pointer' } : pickDefaultVaultRoot();
  }
  return cachedResolution;
}

/** 获取 Hub 根目录（支持 ASSETPLEX_DIR 环境变量 / 指针文件覆盖） */
export function getHubRoot(): string {
  return describeHubRoot().root;
}

/** 获取 Hub 内某文件的绝对路径 */
export function hubPath(...segments: string[]): string {
  return resolve(getHubRoot(), ...segments);
}

/** 清除根目录缓存（切换位置、测试隔离时调用） */
export function resetHubRootCache(): void {
  cachedResolution = null;
}
