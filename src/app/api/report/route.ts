import { createDeepSeek } from '@ai-sdk/deepseek';
import { convertToModelMessages, type UIMessage } from 'ai';
import { generateReport } from '@/lib/report/generate';
import { interviewStateSchema, initialState, modeSchema } from '@/lib/interview/types';
import { scanForInjection, wrapUntrusted } from '@/lib/security/injection';
import {
  checkRateLimit,
  clientIdentifier,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/security/ratelimit';

/** 报告要用 max 推理预算,实测约 30 秒。给足超时时间。 */
export const maxDuration = 120;

export async function POST(req: Request) {
  if (!process.env.DEEPSEEK_API_KEY) {
    return Response.json(
      { error: '服务端未配置 DEEPSEEK_API_KEY,请在环境变量中设置后重新部署。' },
      { status: 500 },
    );
  }

  // 报告是最贵的一次调用(约 30 秒 + max 推理预算),单独限流
  const limit = checkRateLimit(clientIdentifier(req), RATE_LIMITS.report);
  if (!limit.allowed) return rateLimitResponse(limit);

  const body = (await req.json()) as {
    messages?: UIMessage[];
    mode?: unknown;
    state?: unknown;
    resumeBlock?: string | null;
  };

  const modeParsed = modeSchema.safeParse(body.mode);
  const stateParsed = interviewStateSchema.safeParse(body.state);
  const messages = body.messages ?? [];

  if (!modeParsed.success) {
    return Response.json({ error: '面试模式不合法' }, { status: 400 });
  }
  if (!stateParsed.success) {
    return Response.json({ error: '面试状态不合法' }, { status: 400 });
  }
  if (messages.length === 0) {
    return Response.json({ error: '没有对话记录,无法生成报告' }, { status: 400 });
  }

  try {
    const modelMessages = await convertToModelMessages(messages);
    const deepseek = createDeepSeek({ apiKey: process.env.DEEPSEEK_API_KEY });

    // 简历摘要同样来自客户端,不假设可信 —— 走和面试接口一样的包裹与扫描
    const rawResume = body.resumeBlock;
    const resumeBlock =
      typeof rawResume === 'string' && rawResume.trim() !== ''
        ? wrapUntrusted({
            content: rawResume,
            description: '候选人简历的结构化摘要(由系统从上传文件中提取)',
            scan: scanForInjection(rawResume),
          })
        : null;

    const report = await generateReport({
      model: deepseek('deepseek-flash'),
      state: stateParsed.success ? stateParsed.data : initialState,
      mode: modeParsed.data,
      messages: modelMessages,
      resumeBlock,
    });

    return Response.json({ report });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: `报告生成失败:${message}` }, { status: 500 });
  }
}
