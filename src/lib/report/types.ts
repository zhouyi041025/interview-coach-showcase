/**
 * 面试报告的数据契约
 *
 * 报告是整个产品的"交付物" —— 用户练完之后带走的东西。
 * 所以它不能只有分数,必须包含**可行动的改进项**。
 *
 * 设计上刻意区分三块:
 *   1. 分数(我表现如何)      → overallScore + dimensions
 *   2. 亮点(我做对了什么)    → strengths
 *   3. 差距与行动(我该做什么) → gaps + studyPlan
 *
 * 第 3 块是最容易被做漏、但最有价值的部分。一份只说"你 3.2 分"的报告是没用的。
 */
import { z } from 'zod';
import { DIMENSIONS } from '@/lib/interview/rubric';
import { MODES, PHASES } from '@/lib/interview/types';

/** 报告里的一个维度得分 */
export const dimensionScoreSchema = z.object({
  /** 维度 id,对应 rubric.ts 里的 DIMENSIONS */
  id: z.string(),
  /** 维度名称(存一份,方便历史数据展示时不依赖代码变更) */
  name: z.string(),
  /** 1-5 分 */
  score: z.number().min(1).max(5),
  /** 一句话说明这个分数是怎么来的 */
  evidence: z.string(),
});

/** 一条改进项 */
export const gapSchema = z.object({
  /** 问题是什么 */
  issue: z.string(),
  /** 面试中的具体证据(引用候选人说过的话或简历内容) */
  evidence: z.string(),
  /** 应该怎么改 —— 必须是可执行的,不能是"多练习"这种空话 */
  action: z.string(),
  /** 优先级 */
  priority: z.enum(['high', 'medium', 'low']),
});

/** 报告 */
export const reportSchema = z.object({
  /** 一句话总评 */
  summary: z.string(),
  /** 总体分数,1-5。可以由模型综合判断,不必等于各维度加权平均 */
  overallScore: z.number().min(1).max(5),
  /** 一句话定性,例如"有做法但缺少技术判断的呈现" */
  headline: z.string(),
  /** 各维度得分 */
  dimensions: z.array(dimensionScoreSchema),
  /** 亮点:做对了什么(必须具体) */
  strengths: z.array(z.string()),
  /** 差距与改进项,按优先级排序 */
  gaps: z.array(gapSchema),
  /** 复习计划:接下来该补什么 */
  studyPlan: z.array(z.string()),
  /** 面试官想对候选人说的话(可以带点人情味) */
  closingNote: z.string(),
});

export type DimensionScore = z.infer<typeof dimensionScoreSchema>;
export type Gap = z.infer<typeof gapSchema>;
export type InterviewReport = z.infer<typeof reportSchema>;

/**
 * 一次完整面试的存档。
 *
 * 存在浏览器本地(不引入数据库),用于历史趋势对比。
 */
export const interviewRecordSchema = z.object({
  id: z.string(),
  /** 完成时间(ISO 字符串) */
  completedAt: z.string(),
  mode: z.enum(MODES),
  /** 是否用了简历 */
  usedResume: z.boolean(),
  /** 候选人姓名(从简历里读到的,可能为空) */
  candidateName: z.string().nullable(),
  /** 最终阶段 */
  finalPhase: z.enum(PHASES),
  /** 实际问了几题 */
  questionCount: z.number().int().min(0),
  /** 逐轮评估结果(用于趋势和回放) */
  assessments: z.array(
    z.object({
      score: z.number(),
      weakPoint: z.string(),
      comment: z.string(),
    }),
  ),
  /** 深挖过的话题 */
  topics: z.array(z.string()),
  /**
   * 这场面试的 token 用量(按模型分组)。
   * 用 default 保证向后兼容 —— 第 6 周之前的历史记录没有这个字段。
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
  /** 生成的报告 */
  report: reportSchema,
});

export type InterviewRecord = z.infer<typeof interviewRecordSchema>;

/** 浏览器本地存储的 key */
export const HISTORY_STORAGE_KEY = 'interview-coach/history/v1';

/** 最多保留多少条历史记录(本地存储有配额限制) */
export const MAX_HISTORY_RECORDS = 30;
