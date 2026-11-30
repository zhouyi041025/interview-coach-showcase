/**
 * 面试的数据契约(Data Contract)
 *
 * 这个文件定义"一次面试里流转的所有数据结构"。它存在的意义:
 *   - 前端、后端、评估脚本三方共用同一套类型定义
 *   - 运行时用 zod 校验,保证模型返回的数据真的符合预期
 *   - 类型即文档:看这个文件就知道系统里有什么数据
 *
 * 这是第 2 周的重要架构改进:从"模型随便说一段话"变成"模型按契约输出结构化数据"。
 */
import { z } from 'zod';

/** 面试的四个阶段,按顺序推进 */
export const PHASES = ['opening', 'project', 'technical', 'closing'] as const;

export const phaseSchema = z.enum(PHASES);
export type Phase = z.infer<typeof phaseSchema>;

export const PHASE_LABELS: Record<Phase, string> = {
  opening: '开场与自我介绍',
  project: '项目深挖',
  technical: '技术原理',
  closing: '反问环节',
};

/** 面试模式:两种产品性格 */
export const MODES = ['strict', 'coach'] as const;
export const modeSchema = z.enum(MODES);
export type Mode = z.infer<typeof modeSchema>;

export const MODE_LABELS: Record<Mode, string> = {
  strict: '严格面试官',
  coach: '耐心陪练',
};

/**
 * 评估结果 —— 模型对候选人上一轮回答的判断。
 *
 * 注意:这个结构**不在面试过程中展示分数**(严格模式),而是:
 *   - coach 模式:立刻展示给候选人
 *   - strict 模式:攒起来,结束后的报告里统一复盘
 */
export const assessmentSchema = z.object({
  /** 1-5 分。1=泛泛而谈,3=有做法但缺量化,5=有取舍有数据有踩坑 */
  score: z.number().int().min(1).max(5),
  /** 这段回答里最含糊、最值得追问的一点 —— 追问策略的依据 */
  weakPoint: z.string().min(1),
  /** 一句话点评,给候选人看 */
  comment: z.string().min(1),
  /** 是否应该就同一话题继续追问(而不是换话题) */
  shouldProbeDeeper: z.boolean(),
});

export type Assessment = z.infer<typeof assessmentSchema>;

/**
 * 判断块 —— 面试官每轮在 JSON 里输出的内部判断。
 *
 * 相比 Assessment 多了两个字段,因为状态机需要它们才能推进:
 *   - topic:现在聊的是哪个话题,用来判断"该继续追问还是换话题"
 *   - topicChanged:模型自己判断是否换了话题
 */
export const judgmentSchema = assessmentSchema.extend({
  /** 当前正在聊的话题(简短标签,例如"客服知识库问答 - 检索方案") */
  topic: z.string(),
  /** 这一轮是否从上一个话题切换到了新话题 */
  topicChanged: z.boolean(),
});

export type Judgment = z.infer<typeof judgmentSchema>;

/** 面试进度状态机 —— 由前端持有并每轮回传(理由见 statemachine.ts) */
export const interviewStateSchema = z.object({
  phase: phaseSchema,
  /** 已问的问题数 */
  questionCount: z.number().int().min(0),
  /** 当前正在深挖的话题 */
  currentTopic: z.string().nullable(),
  /** 该话题已被追问的次数。超过上限必须换话题,防止把候选人问死 */
  probeCountForTopic: z.number().int().min(0),
  /** 累计评估结果,用于生成最终报告 */
  assessments: z.array(assessmentSchema),
  /**
   * 累计 token 用量(按模型分组)。
   *
   * 用 default 是为了向后兼容:第 6 周之前产生的状态里没有这个字段,
   * 加上默认值后老状态仍然能被解析,不会让进行中的面试崩掉。
   */
  usage: z
    .array(
      z.object({
        model: z.string(),
        inputTokens: z.number().min(0),
        cacheHitTokens: z.number().min(0),
        cacheMissTokens: z.number().min(0),
        outputTokens: z.number().min(0),
        reasoningTokens: z.number().min(0),
        calls: z.number().int().min(0),
      }),
    )
    .default([]),
});

export type InterviewState = z.infer<typeof interviewStateSchema>;

export const initialState: InterviewState = {
  phase: 'opening',
  questionCount: 0,
  currentTopic: null,
  probeCountForTopic: 0,
  assessments: [],
  usage: [],
};

/** 单个话题最多追问几次。这是防"把候选人问死"的硬限制 */
export const MAX_PROBE_PER_TOPIC = 2;

/** 一次面试的预计题量,用于进度显示 */
export const TARGET_QUESTION_COUNT = 8;
