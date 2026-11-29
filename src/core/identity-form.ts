/**
 * 身份档案形态判定（trim-identity-diagnosis-rules T2）
 *
 * 形态决定用哪套语义规则：persona（AI 是谁）→ P-01~P-04；user-profile（主人是谁）→ U-01~U-04。
 * 判定优先级：元数据声明 > 内容自动判定；两者都要给出可读依据，供界面披露。
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IdentityForm, IdentityFormDetection } from './types.js';

/** 对 AI 本身的职责陈述；命中即按 persona 处理 */
const PERSONA_PATTERN = /(^|\n)\s*(你是|你负责|你的角色|你是一名|你的职责)/;

/** hub.toml 中 [identity] 段的 form 声明 */
const DECLARED_PATTERN = /\[identity\][^\[]*?\bform\s*=\s*"(persona|user-profile)"/;

const FORM_LABEL: Record<IdentityForm, string> = {
  persona: 'AI 人设',
  'user-profile': '用户档案',
};

function asForm(value: string): IdentityForm {
  return value === 'persona' ? 'persona' : 'user-profile';
}

/** 从 Hub 元数据读取形态声明；没有声明或文件不可读返回 null */
export function readDeclaredIdentityForm(hubRoot: string): IdentityForm | null {
  const file = join(hubRoot, 'hub.toml');
  if (!existsSync(file)) return null;
  try {
    const matched = DECLARED_PATTERN.exec(readFileSync(file, 'utf-8'));
    return matched === null ? null : asForm(matched[1] ?? '');
  } catch {
    return null;
  }
}

/**
 * 判定形态：声明优先；无声明时出现「你是 / 你负责」类陈述判 persona，
 * 否则判 user-profile（描述主人本人）。
 */
export function detectIdentityForm(
  content: string,
  declared: IdentityForm | null = null,
): IdentityFormDetection {
  if (declared !== null) {
    return {
      form: declared,
      by: 'declared',
      reason: `元数据声明为${FORM_LABEL[declared]}`,
    };
  }
  if (PERSONA_PATTERN.test(content)) {
    return {
      form: 'persona',
      by: 'heuristic',
      reason: '出现「你是 / 你负责」等对 AI 本身的陈述',
    };
  }
  return {
    form: 'user-profile',
    by: 'heuristic',
    reason: '未出现「你是」类陈述，按用户档案处理',
  };
}
