# 精简人设诊断规则 · 规格

> 变更：trim-identity-diagnosis-rules ｜ 级别：M ｜ 状态：已批准，实施中（2026-11-22）
> 上游：`proposal.md` ｜ 实跑证据：`实操测试/identity-prompt-eval/03-内置prompt实跑记录与诊断.md` §6
> 本文件只描述用户可见行为与契约，不写实现细节。

## 背景

身份诊断一次发 16 条候选规则、9 个输出字段。实测后果是注意力稀释、思考爆炸（GLM-5.3-flash 300 秒不出正文）、口径错配（persona 规则拿去判 user profile）、无效负载（静态规则发给模型但模型无权使用）。本次把候选规则按形态收敛到 4 条，并补上本轮暴露的两个真实缺口。

---

## ADDED Requirements

### R1 按形态只发对应规则

系统 SHALL 按档案形态只发送该形态的 AI 语义规则：persona → P-01~P-04；user-profile → U-01~U-04。

**Scenario 1.1 persona 档案**
- Given 档案含「你是 / 你负责 / 你的角色」这类对 AI 本身的职责陈述
- When 打开诊断配置或零成本预览
- Then 候选规则只有 P-01~P-04 四条
- And 不出现 ID-01~ID-06 的旧编号，也不出现任何 U- 规则

**Scenario 1.2 user-profile 档案**
- Given 档案通篇描述用户本人（我 / 用户 / 本人的偏好、底线、背景），没有 AI 角色声明
- When 打开诊断配置或零成本预览
- Then 候选规则只有 U-01~U-04 四条
- And 诊断结论里不得出现「缺少角色 / 缺少受众 / 缺少完成标准」这类 persona 口径的问题

**Scenario 1.3 静态规则不进提示词**
- Given 任意形态
- When 查看预览的规则块
- Then 只列出 AI 语义规则
- And 静态规则仅以一行「已由程序本地判定，不要重复定罪」的说明出现，不逐条罗列判定信号

### R2 形态判定可解释、可覆盖

系统 SHALL 判定本次诊断形态，并在结果里披露判定来源。

**Scenario 2.1 元数据声明优先**
- Given 身份元数据声明了形态（persona / user-profile）
- When 预览或运行诊断
- Then 按声明的形态选规则，披露来源为「声明」

**Scenario 2.2 自动判定**
- Given 没有形态声明
- When 预览或运行诊断
- Then 含「你是」类陈述判为 persona，否则判为 user-profile，披露来源为「自动判定」并说明依据

**Scenario 2.3 手动覆盖**
- Given 用户在诊断配置里手动切换了形态
- When 预览或运行诊断
- Then 按用户选择的形态选规则，披露来源为「手动选择」，同配置复用缓存时形态参与指纹

### R3 输出契约 8 字段

系统 SHALL 只接受 `ruleId / severity / confidence / finding / impact / suggestion / evidence / patch(可选)`。

**Scenario 3.1 多余字段忽略**
- Given 模型输出里带 `title`
- When 解析结论
- Then 丢弃该字段，不计入 rejected，也不进入最终条目

**Scenario 3.2 缺必填字段**
- Given 模型条目缺 ruleId、finding 或 evidence 中任一项
- When 解析结论
- Then 该条计入 rejected，并在结果里披露 rejected 数量

**Scenario 3.3 越界 ruleId**
- Given 模型给出本次候选之外的 ruleId
- When 解析结论
- Then 该条计入 rejected，不进入报告，不覆盖静态结论

### R4 预算与耗时

**Scenario 4.1 预算内**
- Given 真实主档案
- When 预览
- Then 正文超过 6000 字符时按节截断并披露未发送节名
- And 整条 user 消息预算 10000 字符，超出预算时如实降级为「只有静态结论」，不静默跳过 AI 诊断
- And 预览显示实际发送字符数

**Scenario 4.2 深度诊断可完成**
- Given quality 档（深诊）且已配置 AI
- When 运行诊断
- Then 正常返回含 AI 条目，耗时 < 60 秒（超时上限 180 秒）
- And 若超时或超预算，如实标为「只有静态结论」，且不写缓存

### R5 本轮两个真实缺口

**Scenario 5.1 保密底线落在未发送部分**
- Given 档案正文超过预算被截断
- And 被截断的部分含保密类措辞（保密 / 不可说 / 不提 / NDA 等）
- When 运行诊断
- Then 报告披露「有 N 节未发送」，并单独提示「保密底线可能未被检查」
- And 不得在未检查保密底线的情况下给出「全部通过」的结论

**Scenario 5.2 中英混写**
- Given 同一条约束在档案里中英文各写一遍（语义重复）
- When 运行诊断
- Then 识别为「重复表述」，给出一条合并建议（保留一种写法）
- And 不因中英副本各报一次，不重复定罪

### R6 报告分区

**Scenario 6.1 静态与 AI 结论分区**
- Given 一次诊断同时有静态命中与 AI 条目
- When 查看报告
- Then 静态结论标注「程序本地判定」，AI 结论标注模型与规则版本
- And 静态条目可被补充影响与改法，但不重复计数

### R7 评测门槛

**Scenario 7.1 标注集回归**
- Given 运行 `IDENTITY_EVAL=1` 的评测
- When 对照标注集
- Then precision ≥ 70%、recall ≥ 60%，静态度量「重复定罪」为 0

**Scenario 7.2 重写稿不回归**
- Given 重写稿 v3 作为输入
- When 深度诊断
- Then high / medium 结论为 0，low 条目不超过上一轮基线

---

### R8 诊断设置页按形态展示

诊断设置页 SHALL 只展示当前形态适用的规则，并如实区分「AI 语义」与「本地规则」两类条数；不得再出现「内置 16 条」这种与形态无关的总数。

**Scenario 8.1 user-profile 档案**
- Given 档案被判定（或声明）为 user-profile
- When 打开诊断设置
- Then 顶部条数显示「AI 语义 4 条 · 本地 9 条」（合计 13 条）
- And 规则列表只出现 U-01~U-04 与本地规则
- And 不出现 P-01~P-04，也不出现 ID-01~ID-06

**Scenario 8.2 persona 档案**
- Given 档案被判定（或声明）为 persona
- When 打开诊断设置
- Then 顶部条数显示「AI 语义 4 条 · 本地 9 条」
- And 规则列表只出现 P-01~P-04 与本地规则，不出现任何 U- 规则与旧 ID-01~ID-06

**Scenario 8.3 默认折叠不误导**
- Given 规则列表默认折叠
- When 未展开规则
- Then 折叠区展示的前几条优先为该形态的 AI 语义规则
- And 条数文案与实际参与诊断的规则数一致（不是被折叠后的可见条数）

**Scenario 8.4 形态来源可见**
- Given 本次形态来自自动判定
- When 查看诊断设置或结果
- Then 显示「按用户档案诊断（自动判定：未出现『你是』类陈述）」这类可读说明
- And 不把判定依据写成一串规则编号

---

## 明确不做

- 不改静态规则的实现，只改「是否进提示词」
- 不改分发链路与适配器
- 不改评测集已有 30 条样本的语义（只新增样本）

## 待维护者确认（可回「按推荐」）

1. R5.1 保密底线提示：推荐**要**，宁可多一句提示，也不给假通过。
2. R5.2 中英混写：推荐按「重复表述」报 medium 及以下，不建议直接判 high。
3. 形态声明落点：推荐 `hub.toml` 的 `[identity] form = "persona" | "user-profile"`，没有声明时自动判定。
