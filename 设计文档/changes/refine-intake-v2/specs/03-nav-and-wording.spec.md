# Spec · 导航与文案修正

## Capability

修正两处会误导用户的界面文案，且不改任何功能语义。

## Scenario 1：一级导航第四项

- Given 用户查看侧栏
- Then 第四项文案为「分发同步」
- And 不得出现「分发分发」
- And 该判断依据为「推动资产到工具 + 反向拉回工具侧改动」的既有语义，不是术语替换的副作用

## Scenario 2：装配视图的视角切换

- Given 用户进入资产查看 → 装配视图
- Then 视角切换区的标签为「装配视角」，而不是「查看工具」
- And 标签右侧或下方有一行说明：「我的资产箱 = 完整来源；某个工具 = 它启动时实际读到的顺序」
- And 每个视角按钮的 `aria-pressed` 正确反映当前选中项
- And 无障碍分组名同步改为「装配视角」

## Scenario 3：术语一致性

- Given 全站用户可见文案
- Then 不得出现「分发分发」这一重复词
- And 兼容层保留：`forbidden-terms` 规则不得把「分发同步」误判为禁用词

## 验收

- `web/src/components/layout/Sidebar.test.tsx` 断言更新为「分发同步」
- `web/src/pages/Assets.test.tsx` 断言更新为「装配视角」
- 全站 grep「分发分发」为 0 命中（含注释与测试）
