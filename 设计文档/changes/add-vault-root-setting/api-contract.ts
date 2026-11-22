/**
 * 资产库存储位置 API 契约（add-vault-root-setting）
 */

/** 根目录来源 */
export type VaultRootSource =
  | 'env'
  | 'pointer'
  | 'auto-existing'
  | 'auto-non-system-drive'
  | 'auto-install-dir'
  | 'home';

export interface VaultRootInfo {
  /** 当前资产库根目录绝对路径 */
  root: string;
  source: VaultRootSource;
  /** 环境变量锁定：界面不可改 */
  envLocked: boolean;
  /** 推荐的默认位置（新装用户将采用的路径） */
  suggestedRoot: string;
  /** 是否位于系统盘（Windows C 盘） */
  onSystemDrive: boolean;
  /** 当前根目录是否符合 AssetPlex 资产库结构（含 hub.toml） */
  isVault: boolean;
  assetFileCount: number;
  totalBytes: number;
}

/** GET /api/hub/vault-root */
export type GetVaultRootApi = () => VaultRootInfo;

export interface SetVaultRootRequest {
  /** 目标绝对路径（支持 ~ 开头） */
  path: string;
  /** 是否把现有资产复制过去（不删除原目录） */
  migrate: boolean;
}

export interface SetVaultRootResponse {
  ok: true;
  root: string;
  previousRoot: string;
  /** 实际复制的文件数（接管已有库或未迁移时为 0） */
  copiedFiles: number;
  /** 目标原本就是一个资产库，直接接管 */
  adoptedExisting: boolean;
}

/** PUT /api/hub/vault-root */
export type SetVaultRootApi = (body: SetVaultRootRequest) => SetVaultRootResponse;

/** POST /api/hub/vault-root/open */
export type OpenVaultRootApi = () => { ok: true };
