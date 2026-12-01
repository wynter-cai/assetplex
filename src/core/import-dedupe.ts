/**
 * 收纳重复识别（redesign-asset-lifecycle T6，spec B3）
 *
 * 在入库前用内容哈希比对工具侧源文件与箱内目标文件：
 * - 箱内无同名文件 → new（可收进）
 * - 内容相同 → already-in-vault（已在箱内，默认不勾）
 * - 同名但内容不同 → name-conflict（重名，必须改名或跳过，不得覆盖）
 *
 * 哈希读取与箱内路径解析均由调用方注入，本模块为纯函数，便于测试与复用。
 * 任一侧哈希读不到时不宣称「内容相同」，按重名保守处理，避免误判导致覆盖。
 */

export type IntakeDisposition = 'new' | 'already-in-vault' | 'name-conflict';

export interface IntakeDedupeInput {
  tool: string;
  hubTargetPath: string;
  absolutePath: string;
  category: string;
}

export interface IntakeDecision extends IntakeDedupeInput {
  disposition: IntakeDisposition;
  /** 结果页展示的可读原因 */
  reason: string;
}

/** 内容哈希读取器：读不到返回 undefined */
export type IntakeHashReader = (absolutePath: string) => string | undefined;

/** 箱内目标文件绝对路径解析：箱内没有该文件时返回 undefined */
export type IntakeVaultPathResolver = (hubTargetPath: string) => string | undefined;

export function classifyIntakeItem(
  item: IntakeDedupeInput,
  readHash: IntakeHashReader,
  vaultPathOf: IntakeVaultPathResolver,
): IntakeDecision {
  const vaultPath = vaultPathOf(item.hubTargetPath);
  if (vaultPath === undefined) {
    return { ...item, disposition: 'new', reason: '箱内没有同名资产' };
  }

  const sourceHash = readHash(item.absolutePath);
  const vaultHash = readHash(vaultPath);
  if (sourceHash !== undefined && vaultHash !== undefined && sourceHash === vaultHash) {
    return { ...item, disposition: 'already-in-vault', reason: '内容与箱内资产相同' };
  }

  return {
    ...item,
    disposition: 'name-conflict',
    reason: '名称相同但内容不同，需改名或跳过，不得覆盖箱内资产',
  };
}

export function buildIntakeDecisions(
  items: IntakeDedupeInput[],
  readHash: IntakeHashReader,
  vaultPathOf: IntakeVaultPathResolver,
): IntakeDecision[] {
  return items.map((item) => classifyIntakeItem(item, readHash, vaultPathOf));
}
