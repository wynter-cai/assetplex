/**
 * 设置页深链解析（refine-intake-v2 T5 补丁，spec 01 Scenario 8）
 *
 * 收纳完成页的「回退本次写入」跳 `/settings#settings-version`，
 * 这里把 hash 解析成设置分组 id，解析不出来就当没传，不猜。
 */

export function settingsSectionFromHash(
  hash: string,
  ids: readonly string[],
): string | null {
  const target = hash.replace(/^#/, '').replace(/^settings-/, '');
  if (target === '') return null;
  return ids.includes(target) ? target : null;
}
