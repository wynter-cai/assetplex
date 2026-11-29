/**
 * 身份档案形态判定（trim-identity-diagnosis-rules T2）
 *
 * 覆盖：元数据声明优先、内容自动判定 persona / user-profile、无信号回退用户档案。
 */

import { describe, expect, it } from 'vitest';
import { detectIdentityForm } from '../../../src/core/identity-form.js';

describe('detectIdentityForm', () => {
  it('元数据声明 persona：来源为声明，不再看正文', () => {
    const result = detectIdentityForm('# 主人档案\n测试用户的偏好。', 'persona');
    expect(result).toMatchObject({ form: 'persona', by: 'declared' });
    expect(result.reason).toContain('声明');
  });

  it('元数据声明 user-profile：来源为声明', () => {
    const result = detectIdentityForm('你是 Translation Bot。', 'user-profile');
    expect(result).toMatchObject({ form: 'user-profile', by: 'declared' });
  });

  it('出现「你是 / 你负责」类陈述：自动判 persona', () => {
    const result = detectIdentityForm('# 身份\n你是翻译助理，负责中英互译。');
    expect(result).toMatchObject({ form: 'persona', by: 'heuristic' });
    expect(result.reason).toContain('你是');
  });

  it('通篇描述用户本人：自动判 user-profile', () => {
    const result = detectIdentityForm('# 用户档案\n测试用户：AI 方案架构师。\n沟通语言：中文。');
    expect(result).toMatchObject({ form: 'user-profile', by: 'heuristic' });
    expect(result.reason).toContain('用户档案');
  });

  it('空内容回退 user-profile，不抛错', () => {
    expect(detectIdentityForm('')).toMatchObject({ form: 'user-profile', by: 'heuristic' });
  });
});
