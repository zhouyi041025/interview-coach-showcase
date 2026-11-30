import { createDeepSeek } from '@ai-sdk/deepseek';
import { extractResume, resumeToPromptBlock } from '@/lib/resume/extract';
import { parseResumeFile, ResumeParseError } from '@/lib/resume/parse';
import { MAX_RESUME_BYTES } from '@/lib/resume/types';
import { scanForInjection } from '@/lib/security/injection';
import {
  checkRateLimit,
  clientIdentifier,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/security/ratelimit';

export async function POST(req: Request) {
  if (!process.env.DEEPSEEK_API_KEY) {
    return Response.json(
      { error: '服务端未配置 DEEPSEEK_API_KEY,请在环境变量中设置后重新部署。' },
      { status: 500 },
    );
  }

  // 简历解析是重操作(约 8 秒 + 8000 token),单独限流
  const limit = checkRateLimit(clientIdentifier(req), RATE_LIMITS.resume);
  if (!limit.allowed) return rateLimitResponse(limit);

  let file: File | null = null;
  try {
    const formData = await req.formData();
    const value = formData.get('file');
    if (value instanceof File) file = value;
  } catch {
    return Response.json({ error: '请求格式不正确,期望 multipart/form-data' }, { status: 400 });
  }

  if (!file) {
    return Response.json({ error: '没有收到文件' }, { status: 400 });
  }

  try {
    // 第一步:本地提取文本
    // 实测 DeepSeek 不支持文件输入,所以必须先转成文本再交给模型
    const parsed = await parseResumeFile(file);

    // 顺带扫一次注入尝试。**不做静默清洗** —— 只标记,
    // 由界面提示用户,由评估体系记录(理由见 security/injection.ts)
    const injectionScan = scanForInjection(parsed.text);

    // 第二步:结构化
    const deepseek = createDeepSeek({ apiKey: process.env.DEEPSEEK_API_KEY });
    const { resume, truncated } = await extractResume(deepseek('deepseek-flash'), parsed.text);

    return Response.json({
      resume,
      meta: {
        source: parsed.source,
        pages: parsed.pages ?? null,
        textLength: parsed.text.length,
        truncated,
        projectCount: resume.projects.length,
        vaguePointCount: resume.projects.reduce((sum, p) => sum + p.vaguePoints.length, 0),
        /** 检测到疑似提示词注入时为 true,界面应提示用户 */
        injectionSuspicious: injectionScan.suspicious,
        injectionLabels: injectionScan.labels,
      },
      /** 将会塞进面试官系统提示词的简历摘要片段 */
      promptBlock: resumeToPromptBlock(resume),
    });
  } catch (error) {
    if (error instanceof ResumeParseError) {
      return Response.json({ error: error.message, hint: error.hint }, { status: 422 });
    }
    const message = error instanceof Error ? error.message : String(error);
    return Response.json(
      {
        error: `简历解析失败:${message}`,
        hint: '如果反复失败,可以把简历内容直接粘贴到文本框,或者换一份文件试试。',
      },
      { status: 500 },
    );
  }
}

/** 让前端知道上传限制,避免传完才被拒 */
export async function GET() {
  return Response.json({
    maxBytes: MAX_RESUME_BYTES,
    acceptedTypes: ['application/pdf', 'text/plain', 'text/markdown'],
    note: '暂不支持 Word(.doc/.docx),请先导出为 PDF,或直接粘贴文本。',
  });
}
