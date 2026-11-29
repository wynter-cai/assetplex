/**
 * 身份诊断配置 / 预览 / 运行路由（redesign-identity-workbench T6）
 *
 * GET  /api/identity/diagnosis/config   默认规则清单、预设与配置
 * POST /api/identity/diagnosis/preview  零成本预览：同一拼装函数，不写缓存不调模型
 * POST /api/identity/diagnosis/run      按配置运行：静态恒跑 + 语义增量，同配置复用缓存
 *
 * 错误约定：400 配置非法（全部关闭 / 偏好超长 / hubPath 不是主档案）；
 * 404 主档案不存在；422 规则集未加载。
 */

import { Hono } from 'hono';
import { buildIdentityDoc, MAIN_PROFILE_PATH, type IdentitySourceFile } from '../../core/identity-doc.js';
import { detectIdentityForm, readDeclaredIdentityForm } from '../../core/identity-form.js';
import { getHubRoot } from '../../utils/paths.js';
import type { IdentityForm, IdentityFormDetection } from '../../core/types.js';
import {
  buildDiagnosisConfigDefaults,
  configFingerprint,
  enabledIdentityRules,
  hashPreference,
  identityReportId,
  skippedIdentityRuleIds,
  suggestionFromFinding,
  validateDiagnosisConfig,
  type RuleOriginInfo,
} from '../../core/identity-diagnosis.js';
import { buildIdentityPrompt } from '../../core/identity-prompt.js';
import { runIncrementalChecks } from '../../core/diagnosis-llm.js';
import { runStaticChecks } from '../../core/diagnosis-static.js';
import { overallFromFindings } from '../../core/diagnosis-report.js';
import {
  computeDoctorCacheKey,
  hashDoctorContent,
  sanitizeDoctorEntries,
  type DoctorCacheStore,
} from '../../core/doctor-cache.js';
import {
  diagnosisThinking,
  diagnosisTimeoutMs,
  isAiConfigComplete,
  loadAiClassifyConfig,
  type AiConfigStore,
} from '../../core/ai-config.js';
import type { LlmClient } from '../../core/skill-ai-classification.js';
import type { DiagnosisConfig, DiagnosisRuleSet, DiagnosisRunRequest } from '../../core/types.js';
import { loadRouteRuleSet } from '../lib/rule-registry.js';
import { nodeAiConfigStore, nodeDoctorCacheStore } from '../lib/node-ai-classify-store.js';
import { nodeIdentityReportStore, nodeIdentitySource } from '../lib/node-identity-store.js';
import type { IdentityReportStore } from '../../core/identity-apply.js';
import { createOpenAiLlmClient } from '../lib/openai-llm-client.js';

export interface IdentityDiagnosisRouteDeps {
  ruleSet?: DiagnosisRuleSet | null;
  /** 用户规则来源（规则合并层提供），用于列表标注「我的规则 / 覆盖内置」 */
  ruleOrigins?: Map<string, RuleOriginInfo>;
  aiConfigStore?: AiConfigStore;
  llmClient?: LlmClient;
  cache?: DoctorCacheStore;
  /** 诊断报告留档（采纳应用按 reportId 取回） */
  reportStore?: IdentityReportStore;
  listSourceFiles?: () => IdentitySourceFile[];
  now?: () => string;
}

function parseObject(raw: unknown): Record<string, unknown> | null {
  return typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : null;
}

export function createIdentityDiagnosisRoutes(deps: IdentityDiagnosisRouteDeps = {}): Hono {
  const routes = new Hono();
  const registry = loadRouteRuleSet(deps.ruleSet);
  const listSourceFiles = deps.listSourceFiles ?? nodeIdentitySource.list;
  const aiConfigStore = deps.aiConfigStore ?? nodeAiConfigStore;
  const cache = deps.cache ?? nodeDoctorCacheStore;
  const reportStore = deps.reportStore ?? nodeIdentityReportStore;
  const now = deps.now ?? (() => new Date().toISOString());

  /** 规则集不可用时的统一出口 */
  const ruleSetOrError = (): DiagnosisRuleSet | null => registry.ruleSet;

  /** 形态判定：请求手动覆盖 > 元数据声明 > 内容自动判定 */
  const resolveForm = (content: string, override: unknown): IdentityFormDetection => {
    if (override === 'persona' || override === 'user-profile') {
      const form: IdentityForm = override;
      return { form, by: 'manual', reason: '按你在诊断设置里手动选择的形态' };
    }
    return detectIdentityForm(content, readDeclaredIdentityForm(getHubRoot()));
  };

  routes.get('/config', (c) => {
    if (registry.error !== null) return c.json({ error: registry.error.message }, 422);
    const ruleSet = ruleSetOrError();
    if (ruleSet === null) return c.json({ error: '规则集未加载：未找到 diagnosis-rules.yaml' }, 422);
    const doc = buildIdentityDoc(listSourceFiles());
    const detection = resolveForm(doc?.content ?? '', undefined);
    return c.json({
      ...buildDiagnosisConfigDefaults(ruleSet, {
        form: detection.form,
        ...(deps.ruleOrigins === undefined ? {} : { origins: deps.ruleOrigins }),
      }),
      detectedForm: detection.form,
      detectedBy: detection.by,
      detectedReason: detection.reason,
    });
  });

  routes.post('/preview', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const p = parseObject(body);
    if (p === null) return c.json({ error: '请求体必须是 JSON 对象' }, 400);
    if (registry.error !== null) return c.json({ error: registry.error.message }, 422);
    const ruleSet = ruleSetOrError();
    if (ruleSet === null) return c.json({ error: '规则集未加载：未找到 diagnosis-rules.yaml' }, 422);
    if (p['hubPath'] !== undefined && p['hubPath'] !== MAIN_PROFILE_PATH) {
      return c.json({ error: `一期只支持主档案：${MAIN_PROFILE_PATH}` }, 400);
    }

    const doc = buildIdentityDoc(listSourceFiles());
    if (doc === null) return c.json({ error: '还没有身份档案' }, 404);
    const detection = resolveForm(doc.content, p['form']);

    const validated = validateDiagnosisConfig(p['config'], ruleSet, detection.form);
    if (!validated.ok) return c.json({ error: validated.error }, 400);

    const rules = enabledIdentityRules(ruleSet, validated.config, detection.form);
    const staticResult = runStaticChecks(
      { kind: 'identity', hubRelativePath: doc.hubPath, content: doc.content },
      { ...ruleSet, rules },
    );
    const prompt = buildIdentityPrompt(
      {
        hubRelativePath: doc.hubPath,
        content: doc.content,
        rules,
        preference: validated.config.preference,
        staticFindings: staticResult.findings,
        form: detection.form,
      },
      { charLimit: validated.config.charBudget },
    );
    const aiConfig = loadAiClassifyConfig(aiConfigStore);
    return c.json({
      segments: prompt.segments,
      system: prompt.system,
      user: prompt.user,
      sentChars: prompt.sentChars,
      model: isAiConfigComplete(aiConfig) ? aiConfig.model : '',
      fullDocument: prompt.fullDocument,
      detectedForm: detection.form,
      detectedBy: detection.by,
      detectedReason: detection.reason,
      ...(prompt.truncatedSections === undefined ? {} : { truncatedSections: prompt.truncatedSections }),
    });
  });

  routes.post('/run', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: '请求体必须是 JSON' }, 400);
    }
    const p = parseObject(body);
    if (p === null) return c.json({ error: '请求体必须是 JSON 对象' }, 400);
    if (p['hubPath'] !== MAIN_PROFILE_PATH) {
      return c.json({ error: `hubPath 必须是主档案：${MAIN_PROFILE_PATH}` }, 400);
    }
    if (registry.error !== null) return c.json({ error: registry.error.message }, 422);
    const ruleSet = ruleSetOrError();
    if (ruleSet === null) return c.json({ error: '规则集未加载：未找到 diagnosis-rules.yaml' }, 422);

    const doc = buildIdentityDoc(listSourceFiles());
    if (doc === null) return c.json({ error: '还没有身份档案' }, 404);
    const detection = resolveForm(doc.content, p['form']);

    const validated = validateDiagnosisConfig(p['config'], ruleSet, detection.form);
    if (!validated.ok) return c.json({ error: validated.error }, 400);
    const config: DiagnosisConfig = validated.config;

    const rules = enabledIdentityRules(ruleSet, config, detection.form);
    const scopedRuleSet: DiagnosisRuleSet = { ...ruleSet, rules };
    const staticResult = runStaticChecks(
      { kind: 'identity', hubRelativePath: doc.hubPath, content: doc.content },
      scopedRuleSet,
    );
    const prompt = buildIdentityPrompt(
      {
        hubRelativePath: doc.hubPath,
        content: doc.content,
        rules,
        preference: config.preference,
        staticFindings: staticResult.findings,
        form: detection.form,
      },
      { charLimit: config.charBudget },
    );

    const aiConfig = loadAiClassifyConfig(aiConfigStore);
    const generatedAt = now();
    const fingerprint = configFingerprint(
      ruleSet.version,
      rules.map((rule) => rule.id),
      config.preference,
      detection.form,
    );
    const contentHash = hashDoctorContent(doc.content);
    const force = p['force'] === true;
    const request = p as unknown as DiagnosisRunRequest;
    void request.previousReportId;

    let findings = staticResult.findings;
    let rejectedCount = 0;
    let cached = false;
    let model = '';
    let sentChars = 0;
    let mechanicalOnly = true;

    if (isAiConfigComplete(aiConfig)) {
      model = aiConfig.model;
      sentChars = prompt.sentChars;
      mechanicalOnly = false;
      const key = computeDoctorCacheKey({ kind: 'identity', content: doc.content, rulesHash: fingerprint, model });
      const entries = sanitizeDoctorEntries(cache.load());
      const hit = force ? null : entries[key] ?? null;
      if (hit !== null) {
        findings = hit.findings;
        rejectedCount = hit.rejected;
        cached = true;
      } else {
        const llm =
          deps.llmClient ??
          createOpenAiLlmClient(aiConfig, diagnosisTimeoutMs(aiConfig), undefined, {
            thinking: diagnosisThinking(aiConfig),
            reasoningEffort: aiConfig.diagnosisDepth === 'speed' ? 'low' : 'medium',
          });
        const run = await runIncrementalChecks(
          { kind: 'identity', hubRelativePath: doc.hubPath, content: doc.content, staticFindings: staticResult.findings, ruleSet: scopedRuleSet },
          { llm, charBudget: config.charBudget, buildPrompt: () => prompt },
        );
        findings = run.findings;
        rejectedCount = run.rejected;
        // 超时 / 超预算：保留静态结论，如实标为「只有静态」，不落缓存
        if (run.skippedReason !== null) mechanicalOnly = true;
        if (run.skippedReason === null && run.candidateCount > 0 && run.rejected === 0) {
          entries[key] = {
            findings: run.findings,
            rejected: run.rejected,
            candidateCount: run.candidateCount,
            model,
            rulesVersion: ruleSet.version,
            generatedAt,
          };
          cache.save(entries);
        }
      }
    }

    const reportId = identityReportId(fingerprint, contentHash, generatedAt);
    const suggestions = findings.filter((finding) => !finding.ignored).map(suggestionFromFinding);
    if (suggestions.length > 0) {
      reportStore.save({ reportId, generatedAt, contentHash, suggestions });
    }

    return c.json({
      reportId,
      overall: overallFromFindings([], findings),
      mechanicalOnly,
      suggestions,
      skippedRuleIds: skippedIdentityRuleIds(ruleSet, config, detection.form),
      rejectedCount,
      detectedForm: detection.form,
      detectedBy: detection.by,
      detectedReason: detection.reason,
      disclosure: {
        rulesVersion: ruleSet.version,
        preferenceHash: hashPreference(config.preference),
        rulesFingerprint: fingerprint,
        model,
        sentChars,
        fullDocument: prompt.fullDocument,
        generatedAt,
        cached,
      },
    });
  });

  return routes;
}
