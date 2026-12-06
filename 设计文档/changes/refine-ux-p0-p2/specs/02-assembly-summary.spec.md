# Spec · 资产查看降噪

## Scenario 1：内联摘要替代统计卡

- Given 用户在 `/assets?view=assembly`
- When 页面加载完成
- Then 不再出现四张独立统计卡
- And 显示一行内联摘要：`{totalAlwaysTokens} tokens 每轮固定开销` / `{资产总数} 项资产` / `{layers.length} 层装配` / `已连接 {N} 个工具`
- And 「每轮固定开销」后的「查看构成」可点击，点击滚动到能力目录层
- And 摘要右侧显示需要行动的数量（未分发到全部工具的资产数，取现有清单数据；读取中或失败时不显示该徽标）

## Scenario 2：Token 构成

- Given 装配数据返回各层 tokens
- When 展开能力目录层
- Then 显示一条构成条：各层占比按 tokens 宽度渲染
- And 图例列出各层 tokens 数值
- And 无法估算的层不计入合计，沿用原 `incompleteLayers` 提示文案（改为「部分层无法估算，未计入合计」）

## Scenario 3：六层默认折叠

- Given 装配数据有 6 层
- When 首次渲染
- Then 身份 / 记忆 / 能力目录三层默认展开
- And 工具目录 / 按需正文 / 深度资源默认折叠，标题行仍显示层名、条目数、模式徽标、tokens 与占比
- And 点击标题行可展开/收起，箭头方向同步
- And 任一层的条目超过 5 条时，默认只显示前 5 条，其余折叠为「还有 N 条」

## Scenario 4：不支持与云端记忆

- Given 某层 support 为 unknown/unsupported，或记忆层来自云端
- Then 标题行显示「不支持」或「未知」徽标与原因；不渲染条目；云端记忆保留「不可接管」提示

## 验收

- `web/src/components/assembly/AssemblyView.test.tsx` 更新：断言无四卡、摘要存在、默认展开前三层、折叠层可展开
- 386 项数据下装配页高度显著下降（折叠态每层约一行）
- 1440×800 无横向溢出
