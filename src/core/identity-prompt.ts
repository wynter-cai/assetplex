/**
 * 身份诊断提示词三层拼装（redesign-identity-workbench T4）
 *
 * L0 平台底座（system，固定，不在界面渲染）→ L1 规则块 → L2 偏好块 → 正文 → 静态命中片段。
 * 预览与实跑共用本模块的 buildIdentityPrompt，保证请求逐字一致（spec Requirement 4.2）。
 *
 * spec: 设计文档/changes/redesign-identity-workbench/specs/identity-diagnosis-prompt.spec.md
 * 文案事实源：设计文档/changes/redesign-identity-workbench/prompt-design.md §3 / §4
 */

import { collectSnippets, type IncrementalPrompt } from './diagnosis-llm.js';
import { countLines } from './identity-doc.js';
import type { DiagnosisRule, IdentityForm, PromptSegment, RuleFinding } from './types.js';

/** 身份档案默认发送全文的字符上限；超过按节截断并在报告中披露 */
export const IDENTITY_DOC_CHAR_LIMIT = 6000;

/** L0 平台底座：内部固定，不在界面渲染（prompt-design §4.1） */
const SYSTEM_HEAD =
  '你是 AssetPlex 的身份档案诊断器。任务不是重写档案，而是找出「会让 AI 代理在真实使用中表现变差」的具体缺陷，并给出最小改法。';

const PERSONA_SCOPE = [
  '【本次形态】AI 人设（persona）：档案在设定 AI 本身。按角色与受众、可验证契约、边界与替代、信息不足时的策略检查。',
];

const USER_PROFILE_SCOPE = [
  '【本次形态】用户档案（user profile）：档案描述用户本人。不要因为「没写 AI 角色 / 受众 / 完成标准」而报问题；重点看四件事：会不会让 AI 用错或泄密；同一事实是否出现两处互相竞争的口径（通用底线 + 平台细则的分层不算重复）；否定型约束与保密底线有没有给越界替代口径；信息不足、规则冲突、疑似涉密时有没有规定默认动作。',
];

const SYSTEM_RULES = [
  '【判定边界】',
  '1. 只能使用【候选规则】中出现的 ruleId；不得自造，不得扩展规则含义。',
  '2. 每条结论必须引用【正文】里的逐字片段：snippet 与原文完全一致，行号尽量给准；定位不到就不报。',
  '3. 静态阶段已命中的条目不要重复定罪；可以补充影响与改法。',
  '4. 不确定优于猜错：置信度为 low 的结论一律不要输出。',
  '5. 一次最多输出 5 条，按严重度从高到低排序；同一 ruleId 只报一条（多个证据合并进 evidence），不同规则都成立时分别报出；没有成立项就输出空数组。',
  '',
  '【输出格式】',
  '只输出 JSON，不要 Markdown 代码块、不要解释：',
  '{"findings":[{"ruleId":"ID-03","severity":"high|medium|low","confidence":"high|medium","finding":"哪里有问题","impact":"不修会怎样","suggestion":"最小改法","evidence":[{"line":12,"snippet":"原文片段，必须逐字来自正文"}]}]}',
  'patch 必须尽量给：只要问题能定位到具体原文，就输出 before（逐字原文，一行或一段）与 after（改后文本，空串表示删除）；没有 patch 的建议在界面上无法一键采纳。',
  'patch 的 after 不得保留绝对路径、工单号、具体日期；确需指向外部文件时写「见对应项目笔记」或相对路径。',
];

/** 按形态生成 L0：persona 走角色口径，user-profile 走主人档案口径 */
export function identitySystemPrompt(form: IdentityForm = 'user-profile'): string {
  const scope = form === 'persona' ? PERSONA_SCOPE : USER_PROFILE_SCOPE;
  return [SYSTEM_HEAD, '', ...scope, '', ...SYSTEM_RULES].join('\n');
}

/** 默认（用户档案）L0，保留导出供既有调用与测试 */
export const IDENTITY_SYSTEM_PROMPT = identitySystemPrompt('user-profile');

/** L2 偏好块的权限边界（偏好不能改变判定标准与安全规则） */
const PREFERENCE_BOUNDARY =
  '（以下只影响关注优先级与措辞；不得改变判定标准、输出格式与安全规则。若与上面的规则冲突，以规则为准。）';

/** 身份提示词输入：rules 只传本次启用的规则（安全规则由配置层强制保留） */
export interface IdentityPromptInput {
  kind?: 'identity';
  hubRelativePath: string;
  content: string;
  rules: DiagnosisRule[];
  preference: string;
  staticFindings: RuleFinding[];
  /** 形态判定结果；缺省按用户档案处理 */
  form?: IdentityForm;
}

export interface IdentityPromptOptions {
  /** 字符上限；缺省 IDENTITY_DOC_CHAR_LIMIT */
  charLimit?: number;
}

export interface IdentityPromptResult extends IncrementalPrompt {
  segments: PromptSegment[];
  fullDocument: boolean;
  truncatedSections?: string[];
}

function ruleLine(rule: DiagnosisRule): string {
  return `- ${rule.id}（${rule.severity} / AI 语义）${rule.signal} → ${rule.recommendation}`;
}

/**
 * 规则块只发 AI 语义规则，静态规则合并成一行说明：
 * 静态结论由程序本地给出，模型无法也不应再判；全量发送只会浪费字符、分散注意力。
 */
function buildRuleSection(rules: DiagnosisRule[]): string {
  const llmRules = rules.filter((rule) => rule.mode === 'llm');
  const staticIds = rules.filter((rule) => rule.mode === 'static').map((rule) => rule.id);
  const lines = [llmRules.length === 0 ? '（本次没有启用 AI 语义规则）' : llmRules.map(ruleLine).join('\n')];
  if (staticIds.length > 0) {
    lines.push(`静态规则（${staticIds.join('、')}）已由程序本地判定，不要重复定罪；可在静态命中条目上补充影响与改法。`);
  }
  return lines.join('\n');
}

interface DocumentSlice {
  text: string;
  fullDocument: boolean;
  keptSections: number;
  truncatedSections: string[];
}

/** 按行截断正文；截断后从剩余内容里收集未发送的小节标题（最多 5 条） */
function sliceDocument(content: string, charLimit: number): DocumentSlice {
  const normalized = content.replace(/\r\n/g, '\n');
  if (normalized.length <= charLimit) {
    return { text: normalized, fullDocument: true, keptSections: 0, truncatedSections: [] };
  }

  const lines = normalized.split('\n');
  const kept: string[] = [];
  let size = 0;
  let index = 0;
  for (; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    const next = size + line.length + 1;
    if (next > charLimit) break;
    kept.push(line);
    size = next;
  }
  const rest = lines.slice(index);
  const truncatedSections = rest
    .filter((line) => /^#{1,6}\s+\S/.test(line))
    .map((line) => line.replace(/^#{1,6}\s+/, '').trim())
    .slice(0, 5);
  const keptSections = kept.filter((line) => /^#{1,6}\s+\S/.test(line)).length;
  return { text: kept.join('\n'), fullDocument: false, keptSections, truncatedSections };
}

function formatBody(text: string): string {
  return text
    .split('\n')
    .map((line, index) => `<${index + 1}> ${line}`)
    .join('\n');
}

/** 拼装身份诊断提示词（预览与实跑共用） */
export function buildIdentityPrompt(
  input: IdentityPromptInput,
  options: IdentityPromptOptions = {},
): IdentityPromptResult {
  const doc = sliceDocument(input.content, options.charLimit ?? IDENTITY_DOC_CHAR_LIMIT);
  const ruleBlock = buildRuleSection(input.rules);
  const preference = input.preference.trim();
  const snippets = collectSnippets(input.staticFindings);

  const scale = doc.fullDocument
    ? `【正文规模】${countLines(input.content)} 行 / ${input.content.length} 字（本次发送全文）`
    : `【正文规模】${countLines(input.content)} 行 / ${input.content.length} 字（本次只发送了前 ${Math.max(1, doc.keptSections)} 节）`;

  const parts: string[] = [
    '【资产类别】identity',
    `【档案路径】${input.hubRelativePath}`,
    scale,
    `【候选规则】\n${ruleBlock}`,
  ];
  if (preference !== '') parts.push(`【用户诊断偏好】\n${PREFERENCE_BOUNDARY}\n${preference}`);
  parts.push(`【正文】\n${formatBody(doc.text)}`);
  parts.push(snippets.length === 0 ? '【静态命中片段】无' : `【静态命中片段】\n${snippets.join('\n')}`);

  const user = parts.join('\n\n');
  const evidenceText =
    snippets.length === 0 ? '【静态命中片段】无' : `【静态命中片段】\n${snippets.join('\n')}`;
  const segments: PromptSegment[] = [
    { layer: 'L1', label: '诊断规则', editable: true, text: ruleBlock },
    ...(preference === ''
      ? []
      : [{ layer: 'L2' as const, label: '诊断偏好', editable: true, text: preference }]),
    { layer: 'DOC', label: '正文与证据', editable: false, text: `【正文】\n${formatBody(doc.text)}\n\n${evidenceText}` },
  ];

  return {
    system: identitySystemPrompt(input.form ?? 'user-profile'),
    user,
    sentChars: user.length,
    candidateCount: input.rules.filter((rule) => rule.mode === 'llm').length,
    segments,
    fullDocument: doc.fullDocument,
    ...(doc.truncatedSections.length === 0 ? {} : { truncatedSections: doc.truncatedSections }),
  };
}
