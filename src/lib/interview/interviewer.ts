/**
 * 面试官编排 —— 第 2 周的核心
 *
 * 这里解决的问题:两个目标互相冲突
 *   - 评估要**准**     → 需要开启 thinking(慢)
 *   - 提问要**快**     → 需要流式输出(快)
 *
 * 天真的做法是"先评估再提问",那样每一轮都要等两次模型调用,体验很差。
 *
 * 这里的做法:**并行**。
 *   1. 立刻开始流式生成下一个问题 —— 候选人马上看到面试官在说话
 *   2. 同时(不阻塞)后台跑评估 —— 等结果好了再作为卡片附上
 *
 * 这样用户的感知延迟只取决于流式提问,评估在暗中完成。
 */
import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  convertToModelMessages,
  streamText,
  type LanguageModel,
  type ModelMessage,
  type UIMessage,
} from 'ai';
import { assessmentSchema, type Assessment, type InterviewState, type Judgment } from './types';
import { advanceState } from './statemachine';
import type { RawUsage } from '@/lib/cost/usage';

/** 前端通过这个 key 读取评估结果(数据部件名 data-assessment) */
export const ASSESSMENT_PART = 'assessment';

/** 前端通过这个 key 读取推进后的面试状态(数据部件名 data-state) */
export const STATE_PART = 'state';

export interface InterviewTurnOptions {
  model: LanguageModel;
  /** 模型标识,用于按模型分组统计成本 */
  modelId: string;
  /** 界面消息(用于生成问题) */
  uiMessages: UIMessage[];
  /** 已转换的模型消息(用于评估,避免重复转换) */
  modelMessages: ModelMessage[];
  system: string;
  /** 是否需要对上一轮回答做评估(第一轮不需要) */
  shouldAssess: boolean;
  /** 本轮开始前的状态,用于推进 */
  state: InterviewState;
}

/**
 * 从模型输出的文本里解析出开头的 JSON 判断块。
 *
 * 模型被要求在回复最前面放一个 ```json 代码块。这里把它摘出来,
 * 剩下的自然语言才是要展示给候选人的问题。
 *
 * 解析失败不致命 —— 返回 null,界面就不显示卡片,但对话继续。
 * 这种"优雅降级"的设计比"解析失败就整轮崩掉"好得多。
 */
export function parseJudgmentBlock(raw: string): {
  judgment: Partial<Judgment> | null;
  question: string;
} {
  const fenceMatch = raw.match(/^\s*```(?:json)?\s*\n([\s\S]*?)\n\s*```\s*/);

  if (!fenceMatch) {
    return { judgment: null, question: raw.trim() };
  }

  const jsonText = fenceMatch[1];
  const question = raw.slice(fenceMatch[0].length).trim();

  try {
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;

    // 第一轮规定 score = 0,那不是一个"评估",但仍然携带话题信息,
    // 所以这里不能直接丢弃 —— 只把分数部分清掉。
    const score = typeof parsed.score === 'number' ? parsed.score : 0;
    const topic = typeof parsed.topic === 'string' ? parsed.topic : '';
    const topicChanged = parsed.topicChanged === true;

    if (score <= 0) {
      return { judgment: { score: 0, topic, topicChanged }, question };
    }

    const validated = assessmentSchema.safeParse({
      score,
      weakPoint: parsed.weakPoint ?? '',
      comment: parsed.comment ?? '',
      shouldProbeDeeper: parsed.shouldProbeDeeper ?? false,
    });

    if (validated.success) {
      return { judgment: { ...validated.data, topic, topicChanged }, question };
    }
    // 校验没过:仍然返回话题信息,让状态机可以推进题数
    return { judgment: { score: 0, topic, topicChanged }, question };
  } catch {
    // JSON 坏了:把整个原文当作问题,不显示卡片
    return { judgment: null, question: raw.trim() };
  }
}

/** 把可能不完整的判断块补全成状态机需要的样子 */
function normalizeJudgment(judgment: Partial<Judgment>, previousTopic: string | null): Judgment {
  return {
    score: judgment.score ?? 0,
    weakPoint: judgment.weakPoint ?? '',
    comment: judgment.comment ?? '',
    shouldProbeDeeper: judgment.shouldProbeDeeper ?? false,
    topic: judgment.topic || previousTopic || '未命名话题',
    topicChanged: judgment.topicChanged ?? false,
  };
}

/**
 * 组装一轮面试的响应流。
 *
 * 流程:
 *   1. 立刻写出「卡片骨架」数据部件 —— 界面马上能渲染出卡片
 *   2. 流式输出面试官的问题(以及开头的 JSON 判断块)
 *   3. 流结束后解析判断块,把结构化的评估结果写回去(卡片填上内容)
 */
export function createInterviewTurn({
  model,
  modelId,
  uiMessages,
  modelMessages,
  system,
  shouldAssess,
  state,
}: InterviewTurnOptions): Response {
  const stream = createUIMessageStream({
    originalMessages: uiMessages,
    execute: async ({ writer }) => {
      // ① 先写出卡片骨架,界面立刻有反应
      if (shouldAssess) {
        writer.write({
          type: `data-${ASSESSMENT_PART}`,
          id: `assessment-${Date.now()}`,
          data: { status: 'loading' },
        } as never);
      }

      // ② 流式生成问题。注意 thinking 关闭 —— 对话要快
      const result = streamText({
        model,
        system,
        messages: modelMessages,
        providerOptions: {
          deepseek: { thinking: { type: 'disabled' } },
        },
      });

      writer.merge(result.toUIMessageStream());

      // ③ 等流结束后:解析判断块 + 读取用量
      let judgment: Judgment | null = null;
      let rawUsage: RawUsage | undefined;

      try {
        const raw = await result.text;
        const parsed = parseJudgmentBlock(raw);
        judgment = parsed.judgment
          ? normalizeJudgment(parsed.judgment, state.currentTopic)
          : null;
      } catch (error) {
        if (shouldAssess) {
          writer.write({
            type: `data-${ASSESSMENT_PART}`,
            id: `assessment-${Date.now()}`,
            data: {
              status: 'error',
              message: error instanceof Error ? error.message : '评估解析失败',
            },
          } as never);
        }
      }

      // 用量必须等流结束才可用。拿不到不算错误 —— 只是成本统计缺失。
      try {
        rawUsage = (await result.usage) as RawUsage | undefined;
      } catch {
        rawUsage = undefined;
      }

      // ④ 写回评估卡片内容
      if (shouldAssess) {
        if (judgment && judgment.score > 0) {
          writer.write({
            type: `data-${ASSESSMENT_PART}`,
            id: `assessment-${Date.now()}`,
            data: { status: 'done', assessment: judgment },
          } as never);
        } else if (judgment) {
          writer.write({
            type: `data-${ASSESSMENT_PART}`,
            id: `assessment-${Date.now()}`,
            data: {
              status: 'error',
              message: '本轮未产出结构化评估(不影响对话继续进行)',
            },
          } as never);
        }
      }

      // ⑤ 推进状态(含用量累计)并写回
      const nextState = advanceState(state, judgment, { raw: rawUsage, model: modelId });
      writer.write({
        type: `data-${STATE_PART}`,
        id: `state-${Date.now()}`,
        data: nextState,
      } as never);
    },
  });

  return createUIMessageStreamResponse({ stream });
}

/** 把界面消息转成模型消息。抽出来单独放,方便测试 */
export async function toModelMessages(uiMessages: UIMessage[]): Promise<ModelMessage[]> {
  return convertToModelMessages(uiMessages);
}

/**
 * 判断是否需要评估。
 *
 * 注意:需要**两条以上** user 消息才算真的回答了。
 * 因为第一轮会由前端自动发送一条隐藏的触发消息(见 page.tsx 的 KICKOFF),
 * 那条消息不是回答,不应该触发评估。
 *
 * 这个 bug 是在端到端测试里发现的:第一轮错误地弹出了评估卡片。
 */
export function needsAssessment(uiMessages: UIMessage[]): boolean {
  const userMessageCount = uiMessages.filter((m) => m.role === 'user').length;
  return userMessageCount > 1;
}
