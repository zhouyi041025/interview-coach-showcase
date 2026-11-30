/**
 * 简历解析 —— 第 4 周的核心
 *
 * 产品的差异化就在这里:不是从通用题库抽题,而是**从你自己的简历里挖**。
 *
 * 所以解析不只是"提取信息",还要**识别简历里含糊、经不起追问的地方**。
 * 简历上最常见的写法是"负责 XX 优化"、"提升了效率" —— 这些正是面试官会扎进去的地方。
 * 我们把这些点提前标出来,喂给面试官作为追问线索。
 */
import { z } from 'zod';

/**
 * 每段经历最多标几个含糊点 / 追问方向。
 *
 * ## 这两个数字是被超时逼出来的,不是拍脑袋定的
 *
 * 实测(同一份 2 页简历,deepseek-flash):
 *
 *   vaguePoints 无上限         →  73 条,16,433 输出 token,**64.0 秒**
 *   每段最多 4 条 / 每条 40 字  →  19 条, 4,639 输出 token,**18.8 秒**
 *   每段最多 5 条 / 每条 45 字  →  29 条, 5,471 输出 token,**23.6 秒**
 *
 * Netlify 免费版同步函数**硬性上限 30 秒**(Pro 更短,26 秒),
 * 所以只能选 30 秒内能跑完的方案。取 5 / 4 是上限内的最大值,
 * 同时留出约 6 秒余量应对网络抖动。
 *
 * 如果以后部署平台没有这个限制(比如 Vercel),可以把数字调大。
 */
export const MAX_VAGUE_POINTS_PER_PROJECT = 5;
export const MAX_PROBES_PER_PROJECT = 4;
export const MAX_TECHNOLOGIES_PER_PROJECT = 10;

/** 一段工作/项目经历 */
export const resumeProjectSchema = z.object({
  /** 项目或经历的名称 */
  name: z.string().min(1),
  /** 公司或组织 */
  organization: z.string().nullable(),
  /** 时间范围,例如 "2023.06 - 至今" */
  period: z.string().nullable(),
  /** 候选人在这段经历里做了什么(用简历原文的信息,不要脑补) */
  description: z.string(),
  /** 用到的技术 */
  technologies: z.array(z.string()),
  /** 候选人在其中的角色(如果简历写了) */
  role: z.string().nullable(),
  /**
   * ⭐ 简历里写得含糊、值得面试官深挖的点。
   *
   * 这是本功能的关键产出。典型信号:
   *   - "负责 XX 优化"(负责什么?你自己做了什么?)
   *   - "提升了效率/效果显著"(多少?怎么衡量的?)
   *   - "参与了 XX"(参与是做什么?你负责哪部分?)
   *   - 只有技术名词堆砌,没有问题和解决过程
   *
   * ## 为什么这里**不加** .max() 校验(重要)
   *
   * 数量上限是在**提示词**里约束的,并在 extract.ts 里**用代码截断**。
   * 这里刻意保持宽松的 `z.array(z.string())`。
   *
   * 原因:DeepSeek 走的是 schema 兼容模式,JSON schema 只是"提示",
   * 模型并不严格遵守。实测给数组加 `.max(5)` 之后,模型偶尔仍会返回
   * 6~7 条 → zod 校验失败 → 整个请求报错:
   *
   *   "简历解析失败:No object generated: response did not match schema."
   *
   * 也就是说,严格的 schema 校验把一个"输出略多"的小问题,
   * 变成了"整份简历解析失败"的大问题。宽松 schema + 代码截断更健壮。
   */
  vaguePoints: z
    .array(z.string())
    .describe('每段经历最多 5 条,只保留最值得追问的,每条不超过 45 字,意思重复的合并'),
  /** 建议的追问方向(每个含糊点对应一个具体问题) */
  suggestedProbes: z
    .array(z.string())
    .describe('每段经历最多 4 条,每条不超过 45 字,必须是能直接问出口的问题'),
});

export const resumeSchema = z.object({
  name: z.string().nullable(),
  /** 求职意向岗位 */
  targetRole: z.string().nullable(),
  email: z.string().nullable(),
  /** 工作/项目经历,按时间倒序 */
  projects: z.array(resumeProjectSchema),
  /** 技能关键词 */
  skills: z.array(z.string()),
  /** 教育背景一句话概括 */
  education: z.string().nullable(),
  /** 整体评价:这份简历最值得聊的是哪一段,以及它最大的短板 */
  overallNote: z.string(),
});

export type ResumeProject = z.infer<typeof resumeProjectSchema>;
export type Resume = z.infer<typeof resumeSchema>;

/** 上传大小上限:5MB。简历不该这么大,超过基本是传错了 */
export const MAX_RESUME_BYTES = 5 * 1024 * 1024;

/** 解析结果的来源类型 */
export type ResumeSource = 'pdf' | 'text';

/** 文本太短说明 PDF 可能是扫描件(只提取到很少的文字),需要提示用户 */
export const MIN_USEFUL_TEXT_LENGTH = 80;
