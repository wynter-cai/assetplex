/**
 * 身份诊断标注集回归（redesign-identity-workbench T16）
 *
 * 平时只校验样本结构（CI 零成本）；需要跑真实模型时：
 *   $env:IDENTITY_EVAL = "1"; node node_modules/vitest/vitest.mjs run tests/eval
 * 前置：已在本机配置 OpenAI 兼容端点（~/.assetplex/ai-config.json）。
 * 输出 micro precision / recall 与逐条命中，不写缓存、不改 Hub。
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runIncrementalChecks } from '../../src/core/diagnosis-llm.js';
import { runStaticChecks } from '../../src/core/diagnosis-static.js';
import { loadRouteRuleSet } from '../../src/server/lib/rule-registry.js';
import { isAiConfigComplete, loadAiClassifyConfig } from '../../src/core/ai-config.js';
import { nodeAiConfigStore } from '../../src/server/lib/node-ai-classify-store.js';
import { createOpenAiLlmClient } from '../../src/server/lib/openai-llm-client.js';

interface Sample {
  id: string;
  note: string;
  content: string;
  mustReport: string[];
  mustNotReport: string[];
}

const SAMPLES_PATH = join(process.cwd(), '设计文档', 'changes', 'redesign-identity-workbench', 'eval', 'samples.json');
const samples = JSON.parse(readFileSync(SAMPLES_PATH, 'utf-8')) as Sample[];
const registry = loadRouteRuleSet();
const ruleSet = registry.ruleSet;

describe('标注集结构（始终运行，零模型调用）', () => {
  it('至少 30 条、id 唯一、label 都是身份候选规则', () => {
    expect(samples.length).toBeGreaterThanOrEqual(30);
    expect(new Set(samples.map((sample) => sample.id)).size).toBe(samples.length);
    const known = new Set((ruleSet?.rules ?? []).map((rule) => rule.id));
    for (const sample of samples) {
      for (const id of [...sample.mustReport, ...sample.mustNotReport]) {
        expect(known.has(id), `${sample.id} 引用了不存在的规则 ${id}`).toBe(true);
      }
      const overlap = sample.mustReport.filter((id) => sample.mustNotReport.includes(id));
      expect(overlap, `${sample.id} 同一规则不能既应报又不应报`).toEqual([]);
    }
  });
});

const runReal = process.env['IDENTITY_EVAL'] === '1' ? describe : describe.skip;

runReal('真实模型回归（IDENTITY_EVAL=1）', () => {
  it('跑完整样本集并输出 precision / recall', async () => {
    if (ruleSet === null) throw new Error('规则集未加载');
    const config = loadAiClassifyConfig(nodeAiConfigStore);
    if (!isAiConfigComplete(config)) throw new Error('未配置 AI 端点，跳过真实回归');
    const llm = createOpenAiLlmClient(config, 120_000);

    let tp = 0;
    let fp = 0;
    let fn = 0;
    const detail: string[] = [];

    for (const sample of samples) {
      const doc = { kind: 'identity' as const, hubRelativePath: 'identity/profile.md', content: sample.content };
      const staticResult = runStaticChecks(doc, ruleSet);
      const result = await runIncrementalChecks(
        { ...doc, staticFindings: staticResult.findings, ruleSet },
        { llm, charBudget: 20_000 },
      );
      const reported = new Set(result.findings.map((finding) => finding.ruleId));
      const hit = sample.mustReport.filter((id) => reported.has(id));
      const missed = sample.mustReport.filter((id) => !reported.has(id));
      const unexpected = [...reported].filter((id) => sample.mustNotReport.includes(id));
      tp += hit.length;
      fn += missed.length;
      fp += unexpected.length;
      detail.push(
        `${sample.id} 应报[${sample.mustReport.join(',') || '-'}] 实报[${[...reported].join(',') || '-'}]` +
          `${missed.length > 0 ? ` 漏[${missed.join(',')}]` : ''}${unexpected.length > 0 ? ` 误[${unexpected.join(',')}]` : ''}`,
      );
    }

    const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
    const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
    console.log(`\n[identity-eval] samples=${samples.length} precision=${precision.toFixed(3)} recall=${recall.toFixed(3)}`);
    console.log(detail.join('\n'));
    expect(tp + fn).toBeGreaterThan(0);
  }, 600_000);
});
