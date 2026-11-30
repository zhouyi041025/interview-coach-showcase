import { createDeepSeek } from '@ai-sdk/deepseek';
import type { UIMessage } from 'ai';
import { buildInterviewerSystemPrompt } from '@/lib/interview/prompt';
import { createInterviewTurn, needsAssessment, toModelMessages } from '@/lib/interview/interviewer';
import { RUBRIC } from '@/lib/interview/rubric';
import { interviewStateSchema, initialState, modeSchema, type Mode } from '@/lib/interview/types';
import { PRICING } from '@/lib/cost/usage';
import { scanForInjection, wrapUntrusted } from '@/lib/security/injection';
import {
  checkRateLimit,
  clientIdentifier,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/security/ratelimit';

const MODEL_ID = 'deepseek-flash';

// 创建 DeepSeek 客户端。API Key 从服务器环境变量读取,浏览器永远看不到。
const deepseek = createDeepSeek({
  apiKey: process.env.DEEPSEEK_API_KEY,
});

/** 解析前端传来的面试模式,非法值回落到严格模式 */
function parseMode(value: unknown): Mode {
  const parsed = modeSchema.safeParse(value);
  return parsed.success ? parsed.data : 'strict';
}

/**
 * 解析前端回传的面试状态。
 *
 * 状态由前端持有(理由见 statemachine.ts 的模块注释:无服务器实例会丢内存状态)。
 * 这里做一次 zod 校验 —— 即使状态是客户端可信的,也不该让一个格式错误的对象
 * 把提示词构建搞崩。校验失败就回落到初始状态,面试能继续。
 */
function parseState(value: unknown) {
  const parsed = interviewStateSchema.safeParse(value);
  return parsed.success ? parsed.data : initialState;
}

/**
 * 把前端回传的简历摘要包成安全的提示词块。
 *
 * ⚠️ 这个字段来自客户端,理论上可以被篡改 —— 也就是说即使简历是干净的,
 * 客户端也能往里塞任意内容。所以这里**不假设它是可信的**:
 * 照样走注入扫描和定界符包裹。这样即使被篡改,注入尝试也只是"数据块里的文字"。
 */
function prepareResumeBlock(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;

  const scan = scanForInjection(raw);
  return wrapUntrusted({
    content: raw,
    description: '候选人简历的结构化摘要(由系统从上传文件中提取)',
    scan,
  });
}

/** 返回当前评分标准、定价表和模型 ID。 */
export async function GET() {
  return Response.json({ rubric: RUBRIC, pricing: PRICING, modelId: MODEL_ID });
}

export async function POST(req: Request) {
  // 第一道防线:如果密钥没配好,给出明确的中文提示。
  // 没有这个检查,部署到 Vercel 忘记设环境变量时,只会看到一个看不懂的底层报错。
  if (!process.env.DEEPSEEK_API_KEY) {
    return Response.json(
      { error: '服务端未配置 DEEPSEEK_API_KEY,请在环境变量中设置后重新部署。' },
      { status: 500 },
    );
  }

  // 限流放在最前面:一是保护后面的解析开销,二是保证被限流的请求
  // 不会消耗任何模型调用。注意这是尽力而为的内存限流,局限见 ratelimit.ts。
  const limit = checkRateLimit(clientIdentifier(req), RATE_LIMITS.interview);
  if (!limit.allowed) return rateLimitResponse(limit);

  // ⚠️ 请求体只能读一次 —— 所有分支共用这一次读取的结果
  const body = (await req.json()) as {
    messages?: UIMessage[];
    mode?: unknown;
    /** 已解析的简历摘要片段(由 /api/resume 产出后由前端回传) */
    resumeBlock?: string | null;
    /** 面试进度状态(前端持有,每轮回传) */
    state?: unknown;
  };

  const { messages = [] } = body;
  const mode = parseMode(body.mode);
  const state = parseState(body.state);
  const resumeBlock = prepareResumeBlock(body.resumeBlock);

  try {
    const modelMessages = await toModelMessages(messages);
    const system = buildInterviewerSystemPrompt(state, mode, resumeBlock);

    return createInterviewTurn({
      model: deepseek(MODEL_ID),
      modelId: MODEL_ID,
      uiMessages: messages,
      modelMessages,
      system,
      shouldAssess: needsAssessment(messages),
      state,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: `面试请求处理失败:${message}` }, { status: 500 });
  }
}
