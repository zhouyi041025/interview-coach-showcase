/**
 * 成本核算
 *
 * 数据来源:第 1 周实测得到的 DeepSeek 官方定价 + 真实 token 用量。
 *
 * ## 为什么成本核算在"能演示"和"能上线"之间
 *
 * 一个不知道每次调用花多少钱的 AI 应用,是无法决定"该不该上"的。
 * 更实际的是:它让你能回答"为什么这一版比上一版贵了三倍"。
 *
 * ## 一个关键的实测发现
 *
 * 第 1 周实测发现:**thinking 模式默认开启,而且思考 token 占了输出的 65%~97%**。
 * 也就是说"输出 token"这个笼统的数字里,大部分其实是思考开销。
 * 所以这里的核算把 textTokens 和 reasoningTokens 分开记录 ——
 * 它们价格相同,但只有分开你才知道钱花在"说话"还是"想事情"上。
 */
import { z } from 'zod';

/** 定价表(美元 / 每 1M token)。实测自 DeepSeek 官方文档 */
export const PRICING = {
  'deepseek-flash': {
    inputCacheHit: 0.003,
    inputCacheMiss: 0.15,
    output: 0.6,
    /** 高峰时段价格翻倍。高峰 = 周一至周五 UTC 01:00-04:00 与 06:00-10:00 */
    peakMultiplier: 2,
  },
  'deepseek-v4-pro': {
    inputCacheHit: 0.022,
    inputCacheMiss: 0.66,
    output: 1.98,
    peakMultiplier: 2,
  },
} as const;

export type ModelId = keyof typeof PRICING;

/** 单个模型的用量统计 */
export const modelUsageSchema = z.object({
  model: z.string(),
  inputTokens: z.number().min(0),
  /** 命中缓存的输入 token(价格是未命中的 1/50) */
  cacheHitTokens: z.number().min(0),
  cacheMissTokens: z.number().min(0),
  outputTokens: z.number().min(0),
  /** 其中属于"思考"的部分 */
  reasoningTokens: z.number().min(0),
  /** 调用次数 */
  calls: z.number().int().min(0),
});

export type ModelUsage = z.infer<typeof modelUsageSchema>;

/** 一次面试的总用量 */
export const usageReportSchema = z.object({
  models: z.array(modelUsageSchema),
  totalInputTokens: z.number().min(0),
  totalOutputTokens: z.number().min(0),
  totalTokens: z.number().min(0),
  /** 估算成本(美元)。按非高峰价计算 —— 这是保守估计里的乐观值 */
  estimatedCostUsd: z.number().min(0),
  /** 按高峰价计算的上限 */
  estimatedCostUsdPeak: z.number().min(0),
  /** 缓存命中率,用来判断提示词前缀是否稳定 */
  cacheHitRate: z.number().min(0).max(1),
});

export type UsageReport = z.infer<typeof usageReportSchema>;

/** 空的用量累计器 */
export function emptyUsage(model: string): ModelUsage {
  return {
    model,
    inputTokens: 0,
    cacheHitTokens: 0,
    cacheMissTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    calls: 0,
  };
}

/**
 * 从 AI SDK 返回的 usage 对象里提取我们需要的字段。
 *
 * 注意字段名容易搞错:AI SDK 把缓存命中的 token 放在
 * `inputTokenDetails.cacheReadTokens`,思考 token 放在
 * `outputTokenDetails.reasoningTokens`。第 1 周实测确认过这个结构。
 */
export interface RawUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  inputTokenDetails?: { cacheReadTokens?: number; noCacheTokens?: number };
  outputTokenDetails?: { reasoningTokens?: number; textTokens?: number };
}

/** 把一次调用的用量累加进累计器(返回新对象,不修改原对象) */
export function accumulateUsage(
  current: ModelUsage,
  raw: RawUsage | undefined,
  model: string,
): ModelUsage {
  if (!raw) return { ...current, calls: current.calls + 1 };

  const inputTokens = raw.inputTokens ?? 0;
  const cacheHitTokens = raw.inputTokenDetails?.cacheReadTokens ?? 0;
  // 有些适配器不返回明细,这时把未命中的部分当作全部输入
  const cacheMissTokens =
    raw.inputTokenDetails?.noCacheTokens ?? Math.max(0, inputTokens - cacheHitTokens);

  return {
    model,
    inputTokens: current.inputTokens + inputTokens,
    cacheHitTokens: current.cacheHitTokens + cacheHitTokens,
    cacheMissTokens: current.cacheMissTokens + cacheMissTokens,
    outputTokens: current.outputTokens + (raw.outputTokens ?? 0),
    reasoningTokens: current.reasoningTokens + (raw.outputTokenDetails?.reasoningTokens ?? 0),
    calls: current.calls + 1,
  };
}

/** 计算成本(美元) */
function costOf(usage: ModelUsage, peak: boolean): number {
  const price = PRICING[usage.model as ModelId] ?? PRICING['deepseek-flash'];
  const multiplier = peak ? price.peakMultiplier : 1;

  const inputCost =
    (usage.cacheHitTokens / 1_000_000) * price.inputCacheHit +
    (usage.cacheMissTokens / 1_000_000) * price.inputCacheMiss;
  const outputCost = (usage.outputTokens / 1_000_000) * price.output;

  return (inputCost + outputCost) * multiplier;
}

/** 把多个模型的用量汇总成报告 */
export function summarizeUsage(usages: ModelUsage[]): UsageReport {
  const nonEmpty = usages.filter((u) => u.calls > 0);

  const totalInputTokens = nonEmpty.reduce((s, u) => s + u.inputTokens, 0);
  const totalOutputTokens = nonEmpty.reduce((s, u) => s + u.outputTokens, 0);
  const totalCacheHit = nonEmpty.reduce((s, u) => s + u.cacheHitTokens, 0);

  return {
    models: nonEmpty,
    totalInputTokens,
    totalOutputTokens,
    totalTokens: totalInputTokens + totalOutputTokens,
    estimatedCostUsd: nonEmpty.reduce((s, u) => s + costOf(u, false), 0),
    estimatedCostUsdPeak: nonEmpty.reduce((s, u) => s + costOf(u, true), 0),
    cacheHitRate: totalInputTokens === 0 ? 0 : totalCacheHit / totalInputTokens,
  };
}

/**
 * 把成本格式化成给人看的样子。
 *
 * 一场面试的成本大约是 0.2~0.5 美分,小到需要用多位小数才看得见 ——
 * 所以小于 1 美分时用"美分"作单位,否则用"美元"。
 */
export function formatCost(usd: number): string {
  if (usd === 0) return '$0';
  if (usd < 0.01) return `${(usd * 100).toFixed(2)} 美分`;
  return `$${usd.toFixed(4)}`;
}

/** 格式化成千分位 token 数 */
export function formatTokens(count: number): string {
  return count.toLocaleString('zh-CN');
}
