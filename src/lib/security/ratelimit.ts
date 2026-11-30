/**
 * 简单的内存限流器
 *
 * ## ⚠️ 先说清楚它的局限
 *
 * 这是**尽力而为**的限流,不是可靠的防护。原因:
 *
 * 在无服务器部署(Vercel)上,每个函数实例有自己的内存。
 * 所以这个计数器是**按实例**而非全局的 —— 10 个并发实例就意味着实际配额是 10 倍。
 * 而且实例随时可能被回收,计数也会跟着丢失。
 *
 * **它仍然有价值**,因为它拦住的正是最常见的情况:单个用户手抖连点、
 * 或者脚本在短时间内狂刷。这类流量通常落在同一个实例上,计数能生效。
 *
 * ## 什么时候必须换成真正的方案
 *
 * 如果要做正式测评(有真实成本风险),必须换成跨实例共享的存储:
 *   - Upstash Redis(有免费额度,和 Vercel 集成好)
 *   - Vercel KV
 *   - 或者自建 Redis
 *
 * 换成它们的改动很小:保持 `checkRateLimit` 的签名不变,只换内部实现。
 * 这个文件的结构是刻意为此设计的。
 *
 * ## 为什么现在不做
 *
 * 沿用第 1 周的范围决策:**第一版不引入数据库/外部存储**,
 * 目的是把部署复杂度降到零。对于一个自己和朋友用的练习工具,
 * 内存限流已经足够。为一个"可能被刷"的风险引入一套外部依赖是不划算的。
 */

interface Window {
  /** 当前窗口内已用的次数 */
  count: number;
  /** 窗口重置时间(毫秒时间戳) */
  resetAt: number;
}

/** 每个标识的计数窗口 */
const windows = new Map<string, Window>();

/** 定期清理过期窗口,防止内存无限增长 */
let lastSweep = 0;
function sweep(now: number): void {
  // 最多每分钟清一次,避免每次请求都遍历
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, window] of windows) {
    if (window.resetAt <= now) windows.delete(key);
  }
}

export interface RateLimitRule {
  /** 规则名称(用于提示信息和日志) */
  name: string;
  /** 窗口长度(毫秒) */
  windowMs: number;
  /** 窗口内允许的最大次数 */
  max: number;
}

export interface RateLimitResult {
  allowed: boolean;
  /** 剩余可用次数 */
  remaining: number;
  /** 距离窗口重置还有多少毫秒 */
  retryAfterMs: number;
}

/**
 * 检查并消费一次配额。
 *
 * @param identifier 通常是用 IP + 规则名组合出的标识
 * @param rule       限流规则
 */
export function checkRateLimit(identifier: string, rule: RateLimitRule): RateLimitResult {
  const now = Date.now();
  sweep(now);

  const key = `${rule.name}:${identifier}`;
  const existing = windows.get(key);

  // 没有窗口,或窗口已过期 → 开一个新窗口
  if (!existing || existing.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + rule.windowMs });
    return { allowed: true, remaining: rule.max - 1, retryAfterMs: rule.windowMs };
  }

  // 窗口内还有配额
  if (existing.count < rule.max) {
    existing.count += 1;
    return {
      allowed: true,
      remaining: rule.max - existing.count,
      retryAfterMs: existing.resetAt - now,
    };
  }

  // 超限
  return { allowed: false, remaining: 0, retryAfterMs: existing.resetAt - now };
}

/**
 * 各接口的限流规则。
 *
 * 数值是**按真实成本倒推**的,不是随手填的:
 *
 * - 对话:一场面试约 8-12 轮。20 次/分钟足够正常使用(真实用户是打字驱动的,
 *   一轮要几十秒,不可能打到这个量),但能拦住脚本狂刷。
 * - 简历解析:每次约 8 秒 + 8000 token,是一次性的重操作。
 *   5 次/分钟足够(没人会连续传 5 份简历)。
 * - 报告:每次约 30 秒 + max 推理预算,是最贵的一次调用。3 次/分钟足够。
 */
export const RATE_LIMITS = {
  interview: { name: 'interview', windowMs: 60_000, max: 20 },
  resume: { name: 'resume', windowMs: 60_000, max: 5 },
  report: { name: 'report', windowMs: 60_000, max: 3 },
} as const satisfies Record<string, RateLimitRule>;

/**
 * 从请求头里取出客户端标识。
 *
 * 优先用 Vercel 注入的 `x-forwarded-for`。取不到时回落到一个固定值 ——
 * 这意味着所有取不到 IP 的请求共享同一个配额,比"完全不限流"更安全,
 * 但比"每人独立配额"更严。这是刻意的保守选择。
 */
export function clientIdentifier(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();

  const realIp = req.headers.get('x-real-ip');
  if (realIp) return realIp;

  return 'unknown-client';
}

/** 构造一个标准的 429 响应 */
export function rateLimitResponse(result: RateLimitResult): Response {
  const seconds = Math.ceil(result.retryAfterMs / 1000);
  return Response.json(
    {
      error: `请求太频繁了,请等 ${seconds} 秒后再试。`,
      hint: '这是为了防止误触和滥用设置的保护。正常使用不会触发。',
      retryAfterSeconds: seconds,
    },
    { status: 429, headers: { 'retry-after': String(seconds) } },
  );
}

/** 仅供测试使用:清空所有计数窗口 */
export function resetRateLimits(): void {
  windows.clear();
  lastSweep = 0;
}
