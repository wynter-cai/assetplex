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
import type { DiagnosisRule, PromptSegment, RuleFinding } from './types.js';

/** 身份档案默认发送全文的字符上限；超过按节截断并在报告中披露 */
export const IDENTITY_DOC_CHAR_LIMIT = 6000;

/** L0 平台底座：内部固定，不在界面渲染（prompt-design §4.1） */
export const IDENTITY_SYSTEM_PROMPT = [
  '你是 AssetPlex 的身份档案诊断器。任务不是重写档案，而是找出「会让 AI 代理在真实使用中表现变差」的具体缺陷，并给出最小改法。',
  '',
  '【先判断形态】',
  '1. AI 人设（persona）：出现「你是 / 你负责 / 你的角色」等对 AI 本身的设定，按角色、受众、边界、成功标准检查。',
  '2. 用户档案（user profile）：通篇描述用户本人（如「我 / 用户 / 本人」的偏好、底线、背景），不要因为「没写 AI 角色 / 受众 / 完成标准」而报问题；重点看三件事：会不会让 AI 用错或泄密、是否规定了「信息不足 / 规则冲突 / 疑似涉密」时怎么办（没有就按 ID-06 报）、是否把平台专属规则复述成第二个事实源（有就按 CON-01 报）。',
  '',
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
  'patch 可选：只有能给出可直接替换的原文时才输出；before 必须逐字来自正文，after 为空串表示删除该段。',
].join('\n');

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
    system: IDENTITY_SYSTEM_PROMPT,
    user,
    sentChars: user.length,
    candidateCount: input.rules.filter((rule) => rule.mode === 'llm').length,
    segments,
    fullDocument: doc.fullDocument,
    ...(doc.truncatedSections.length === 0 ? {} : { truncatedSections: doc.truncatedSections }),
  };
}
