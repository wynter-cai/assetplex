# Spec: 资产库存储位置（vault-root）

## ADDED Requirements

### Requirement 1：资产库根目录可解析、可查看

资产库所有资产（identity / skills / rules / mcp / memory / commands / agents）统一存放在一个根目录下。
根目录解析优先级：环境变量 `ASSETPLEX_DIR` > 指针文件 `~/.assetplex/vault-root.json` > 智能默认 > `~/.assetplex`。
智能默认：Windows 上优先第一个可写的非系统盘 `<盘符>:\AssetPlex`；否则安装目录下 `AssetPlexData`；否则 home。

#### Scenario 1.1 查看当前资产库位置
- Given 用户已安装并使用过 AssetPlex
- When 打开设置页
- Then 看到「资产库位置」卡片，显示当前绝对路径（如 `D:\AssetPlex`）、来源说明、资产文件数与占用大小
- And 若路径在 C 盘，卡片给出「建议迁移到非系统盘」的提示

#### Scenario 1.2 环境变量优先且锁定
- Given 进程以 `ASSETPLEX_DIR=E:\MyVault` 启动
- When 查看设置页
- Then 显示 `E:\MyVault`，来源为「环境变量」
- And 卡片提示「由环境变量锁定，界面不可修改」，保存按钮不可用

#### Scenario 1.3 指针文件生效
- Given 指针文件内容为 `{ "root": "D:\\AssetPlex" }` 且未设置环境变量
- When 应用读取任意资产
- Then 读写都落在 `D:\AssetPlex` 下，与 `D:\AssetPlex\skills\...` 一致

### Requirement 2：修改资产库位置并可迁移现有资产

#### Scenario 2.1 迁移到空目录
- Given 当前库在 `C:\Users\demo\.assetplex`，其中有 12 个资产文件
- When 用户在设置页输入 `D:\AssetPlex` 并勾选「迁移现有资产」后保存
- Then 现有资产被完整复制到 `D:\AssetPlex`，指针文件写入新路径
- And 原目录保留不删除，界面提示「已迁移 N 个文件，原目录仍保留可手工清理」
- And 刷新后资产列表数量与迁移前一致，后续新建资产落在新目录

#### Scenario 2.2 只改指向、不搬数据
- Given 目标目录是一个已存在的 AssetPlex 资产库（含 hub.toml）
- When 用户输入该路径且不勾选迁移
- Then 直接切换到该库，界面提示「已接管现有资产库」

#### Scenario 2.3 目标为非空普通目录
- Given 目标目录存在且有文件，但没有 hub.toml
- When 用户保存该路径
- Then 拒绝切换，提示「目标目录非空且不是资产库，请换一个空目录或已有资产库」，当前库不受影响

#### Scenario 2.4 非法路径
- Given 用户输入相对路径、当前库自身、当前库的子目录或父目录
- When 保存
- Then 拒绝并说明原因，不写指针、不复制任何文件

#### Scenario 2.5 迁移中途失败
- Given 复制过程中目标盘写入失败
- When 保存
- Then 不写指针，当前库保持原样，错误信息指出失败原因

### Requirement 3：复制粘贴收纳时知道文件落在哪

#### Scenario 3.1 新建资产显示落盘路径
- Given 当前库根目录为 `D:\AssetPlex`
- When 用户在资产库点「新建」并输入名称 `react-expert`（类别 skill）
- Then 面板显示「将保存到：D:\AssetPlex\skills\react-expert.md」
- And 保存成功后该文件确实出现在此路径

### Requirement 4：打开资产库文件夹

#### Scenario 4.1 一键打开
- Given 当前库根目录存在
- When 用户点击「打开文件夹」
- Then 本机文件管理器打开该目录；目录不存在时提示先创建/修正路径
