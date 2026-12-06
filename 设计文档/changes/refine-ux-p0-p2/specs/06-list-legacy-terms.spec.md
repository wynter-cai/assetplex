# Spec · 清单 / 旧库 / 术语 / 深链 / 报告

## A. 资产清单列（T3）

- Then 列头「分布」改为「分发到」，单元格 `N / M` 保留
- And 顶部摘要显示「N 项没分发到全部工具」，点击跳 `/distribution`
- And 健康列文案改人话：「引用的文件缺失」「描述与另一技能重复」「描述待补」，不再用「死链」等内部词

## B. 旧版资产库下线（T4）

- Given `/assets?view=legacy`
- Then 重定向到 `/assets?view=list`，不再出现「旧版资产库」入口按钮
- And 外部类别（技能 / 智能体 / 裁决准则）仍可进入其专用视图，能力不丢失
- And 浏览器后退不会弹回旧视图

## C. 术语统一（T8）

- 统一为：**收纳 / 收进资产箱 / 分发 / 诊断**
- 删除用户可见文案中的：体检（除已有专有页面名按场景保留）、同步（作动词时改「分发」）、推送、回显、深链、聚合、裁决准则以外的内部叫法
- 类别名统一中文：identity→身份、skill→技能、rule→规则、mcp→MCP、agent→子代理、memory→记忆、preference→偏好；不再出现「智能体 / 子代理」混用（统一「子代理」）

## D. 深链与回看（T9）

- Given `/onboarding?step=3`
- Then 直接进入第 3 屏；非法 step 回退到第 1 屏
- And 底部步骤条可点击回看已完成的步骤
- And 刷新页面停留在当前 step（由 URL 承载）
- And 结束页按钮跳 `/assets?view=assembly`

## E. 体检报告降噪（T10）

- Then `/diagnosis/report` 删除开发者注释式文案，例如「待处理 92 项（与首页同源）」
- And 权重 / 分数 / 问题数按「结论 → 证据 → 建议」三段展示，首屏只给结论
- And 不展示规则集版本、缓存命中等遥测，收进「详情」

## F. 详情抽屉（T3 附加）

- Given 资产详情抽屉显示「同步失败」
- Then 提供「去分发页处理」链接，跳 `/distribution` 并定位到该工具的冲突项（无精确定位时至少跳到页顶）

## 验收

- 相关测试更新并通过：`Assets.test.tsx`、`Onboarding.test.tsx`、`QualityCenter.test.tsx`、`AssetDetailDrawer.test.tsx`
- 全站搜索用户可见中文文案，不再命中上述禁用词（代码注释与测试不算）
