# Spec · 入库覆盖前存旧版快照

## Capability

收纳写入覆盖资产箱已有同名文件时，先保存旧版快照，保证用户能在「系统设置 → 版本与回退」找回被覆盖的内容。

## 现状

`sync-engine` 的 import 路径在 `strategy='overwrite'` 与 `strategy='merge'`（覆盖已有文件）时**直接写盘，不留底**。`src/core/asset-version.ts` 的 `snapshotAssetVersion()` 已具备该能力，`doctor-fix.ts` 已有调用先例，只是入库路径没接。

## Scenario 1：覆盖前快照

- Given 目标 `hubTargetPath` 在资产箱中已存在
- And 该条目的策略为 `overwrite` 或 `merge`
- When 执行入库写入
- Then 写入前先对该文件的当前内容生成一份版本快照
- And 快照可在 `GET /api/asset-versions` 中列出并回退
- And 入库结果条目携带快照标识，便于前端展示「旧版已存，可回退」

## Scenario 2：快照失败不阻断

- Given 快照写入失败（如磁盘只读）
- Then 入库继续执行，不中断整批
- And 该条目的结果里带可读警告「旧版快照未保存：<原因>」
- And 页面在收进结果中汇总「N 项旧版未留底」，不让用户误以为都能回退

## Scenario 3：新文件不快照

- Given 目标 `hubTargetPath` 在资产箱中不存在
- Then 不生成快照，不创建空目录

## Scenario 4：不重复快照

- Given 同一 `hubTargetPath` 在本批次里被写入多次
- Then 只在第一次写入前快照一次，保留最初的旧版

## 验收

- `tests/core/sync-engine*.test.ts` 覆盖：overwrite 前快照、merge 覆盖前快照、快照失败 warning、新文件不快照
- 快照能力复用 `snapshotAssetVersion()`，不新写版本存储
