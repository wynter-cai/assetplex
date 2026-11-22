/**
 * 资产库存储位置（vault root）服务
 *
 * 负责：
 * - 汇报当前资产库根目录、来源、是否系统盘、资产文件数
 * - 切换根目录（写指针文件），可选把现有资产复制到新位置（不删除原目录）
 *
 * 根目录解析本身在 utils/paths（所有读写都走 getHubRoot），本模块只做查询与切换。
 */

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import {
  describeHubRoot,
  expandHome,
  getHubRoot,
  pickPreferredNonSystemRoot,
  resetHubRootCache,
  resolveVaultRootPointerPath,
  writeVaultRootPointer,
  type VaultRootSource,
} from '../utils/paths.js';
import { ensureHubSkeleton } from './hub-skeleton.js';

/** 计入资产统计的类别目录（与 HUB_DIRECTORIES 对应） */
const ASSET_DIRECTORIES = [
  'identity',
  'skills',
  'rules',
  'preferences',
  'mcp',
  'commands',
  'agents',
  'memory',
  'criteria',
] as const;

/** 迁移时跳过的缓存目录：可重建，不占迁移时间与目标盘空间 */
const SKIP_ON_MIGRATE = new Set(['.marketplace-cache']);

export type VaultRootErrorCode =
  | 'ENV_LOCKED'
  | 'INVALID_PATH'
  | 'SAME_PATH'
  | 'NESTED_PATH'
  | 'TARGET_IS_FILE'
  | 'TARGET_NOT_EMPTY'
  | 'TARGET_NOT_WRITABLE'
  | 'COPY_FAILED';

export class VaultRootError extends Error {
  constructor(
    readonly code: VaultRootErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'VaultRootError';
  }
}

export interface VaultRootInfo {
  root: string;
  source: VaultRootSource;
  /** 由环境变量锁定，界面不可改 */
  envLocked: boolean;
  /** 推荐位置（当前在系统盘时给出非系统盘首选，否则同当前） */
  suggestedRoot: string;
  onSystemDrive: boolean;
  /** 根目录存在且含 hub.toml */
  isVault: boolean;
  exists: boolean;
  assetFileCount: number;
  totalBytes: number;
}

export interface ChangeVaultRootInput {
  path: string;
  migrate: boolean;
}

export interface ChangeVaultRootResult {
  root: string;
  previousRoot: string;
  copiedFiles: number;
  adoptedExisting: boolean;
}

/** 是否位于系统盘（Windows 下 C 盘视为系统盘） */
function isOnSystemDrive(root: string): boolean {
  if (process.platform !== 'win32') return false;
  const match = /^([a-z]):/i.exec(root);
  return match !== null && match[1].toUpperCase() === 'C';
}

/** child 是否等于 parent 或位于 parent 之内 */
function isInsideOrEqual(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/** 大小写不敏感地比较两个路径（Windows） */
function samePath(a: string, b: string): boolean {
  const normalizeForCompare = (value: string): string => {
    const out = resolve(value);
    return process.platform === 'win32' ? out.toLowerCase() : out;
  };
  return normalizeForCompare(a) === normalizeForCompare(b);
}

interface WalkStats {
  files: number;
  bytes: number;
}

/** 统计目录下文件数与字节数（跳过隐藏项） */
function walkFiles(dir: string): WalkStats {
  const stats: WalkStats = { files: 0, bytes: 0 };
  if (!existsSync(dir)) return stats;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = walkFiles(full);
      stats.files += sub.files;
      stats.bytes += sub.bytes;
    } else if (entry.isFile()) {
      stats.files += 1;
      stats.bytes += statSync(full).size;
    }
  }
  return stats;
}

/** 汇总各资产类别目录的文件数与大小 */
function countVaultAssets(root: string): WalkStats {
  const total: WalkStats = { files: 0, bytes: 0 };
  for (const dir of ASSET_DIRECTORIES) {
    const sub = walkFiles(join(root, dir));
    total.files += sub.files;
    total.bytes += sub.bytes;
  }
  return total;
}

/** 读取当前资产库位置信息 */
export function getVaultRootInfo(): VaultRootInfo {
  const resolution = describeHubRoot();
  const exists = existsSync(resolution.root);
  const counts = countVaultAssets(resolution.root);
  const onSystemDrive = isOnSystemDrive(resolution.root);
  const preferred = onSystemDrive ? pickPreferredNonSystemRoot() : null;

  return {
    root: resolution.root,
    source: resolution.source,
    envLocked: resolution.source === 'env',
    suggestedRoot: preferred?.root ?? resolution.root,
    onSystemDrive,
    isVault: exists && existsSync(join(resolution.root, 'hub.toml')),
    exists,
    assetFileCount: counts.files,
    totalBytes: counts.bytes,
  };
}

/**
 * 首次运行时把「智能默认目录」固化成指针文件，避免下次启动因盘符变化换位置。
 * 已由环境变量或指针决定时不做任何事。
 */
export function registerVaultRootIfNeeded(): VaultRootInfo {
  const resolution = describeHubRoot();
  if (resolution.source !== 'env' && resolution.source !== 'pointer') {
    writeVaultRootPointer(resolution.root);
  }
  return getVaultRootInfo();
}

/** 目标目录写入探测：尽早给出明确错误，而不是让 cpSync 半途失败 */function assertWritable(dir: string): void {
  try {
    mkdirSync(dir, { recursive: true });
    const probe = join(dir, '.assetplex-write-probe');
    writeFileSync(probe, '');
    unlinkSync(probe);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new VaultRootError('TARGET_NOT_WRITABLE', `目标目录不可写：${dir}（${reason}）`);
  }
}

/** 目录是否为空 */
function isEmptyDirectory(dir: string): boolean {
  try {
    return readdirSync(dir).length === 0;
  } catch {
    return true;
  }
}

/** 把当前库内容复制到目标目录，返回复制的文件数 */
function copyVaultContent(from: string, to: string, skipAbsolutePaths: string[]): number {
  if (!existsSync(from)) return 0;
  const skip = new Set(skipAbsolutePaths.map((p) => resolve(p)));
  let copied = 0;

  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const source = join(from, entry.name);
    if (skip.has(resolve(source))) continue;
    if (entry.isDirectory() && SKIP_ON_MIGRATE.has(entry.name)) continue;
    const stats = entry.isDirectory() ? walkFiles(source) : { files: 1 };
    cpSync(source, join(to, entry.name), { recursive: entry.isDirectory(), force: true });
    copied += stats.files;
  }
  return copied;
}

/**
 * 切换资产库根目录。
 *
 * - 目标必须是绝对路径，且不能是当前库自身或其子/父目录；
 * - 目标已是一个资产库（含 hub.toml）→ 直接接管，不复制；
 * - 目标存在但非空且不是资产库 → 拒绝；
 * - migrate=true → 把当前库内容复制过去，原目录保留不删除。
 */
export function changeVaultRoot(input: ChangeVaultRootInput): ChangeVaultRootResult {
  const resolution = describeHubRoot();
  if (resolution.source === 'env') {
    throw new VaultRootError('ENV_LOCKED', '资产库位置由 ASSETPLEX_DIR 环境变量锁定，请修改环境变量后重启');
  }

  const raw = typeof input.path === 'string' ? input.path.trim() : '';
  if (raw === '') {
    throw new VaultRootError('INVALID_PATH', '请填写资产库路径');
  }
  const expanded = expandHome(raw);
  if (!isAbsolute(expanded)) {
    throw new VaultRootError('INVALID_PATH', '请填写绝对路径，例如 D:\\AssetPlex');
  }
  const target = resolve(expanded);
  const previousRoot = resolution.root;

  if (samePath(target, previousRoot)) {
    throw new VaultRootError('SAME_PATH', '目标路径与当前资产库位置相同，无需切换');
  }
  if (isInsideOrEqual(previousRoot, target) || isInsideOrEqual(target, previousRoot)) {
    throw new VaultRootError('NESTED_PATH', '目标目录不能是当前资产库的子目录或父目录，请换一个独立目录');
  }

  if (existsSync(target) && !statSync(target).isDirectory()) {
    throw new VaultRootError('TARGET_IS_FILE', `目标路径是一个文件：${target}`);
  }

  const targetExists = existsSync(target);
  const adoptedExisting = targetExists && existsSync(join(target, 'hub.toml'));
  if (targetExists && !adoptedExisting && !isEmptyDirectory(target)) {
    throw new VaultRootError(
      'TARGET_NOT_EMPTY',
      '目标目录非空且不是 AssetPlex 资产库，请换一个空目录或已有资产库',
    );
  }

  // 指针文件本身不能随迁移进新库（它描述的是新库位置）
  const pointerFile = resolveVaultRootPointerPath();
  const pointerInsideCurrent = isInsideOrEqual(previousRoot, pointerFile);

  assertWritable(target);

  let copiedFiles = 0;
  if (input.migrate && !adoptedExisting) {
    try {
      copiedFiles = copyVaultContent(previousRoot, target, pointerInsideCurrent ? [pointerFile] : []);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new VaultRootError('COPY_FAILED', `迁移资产失败，当前资产库未改动：${reason}`);
    }
  }

  ensureHubSkeleton(target);
  writeVaultRootPointer(target);
  resetHubRootCache();

  return {
    root: getHubRoot(),
    previousRoot,
    copiedFiles,
    adoptedExisting,
  };
}
