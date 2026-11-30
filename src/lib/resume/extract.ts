/**
 * 把简历文本变成结构化数据
 *
 * 关键要求:**只提取简历里真实写了的,不要脑补。**
 * 这一点必须写死在提示词里 —— 如果模型帮候选人"补全"了项目细节,
 * 后面的面试就会问一些他根本没做过的事,整个产品就废了。
 *
 * 第二个要求:识别"含糊点"。简历上最常见的写法是
 * "负责 XX 优化"、"效果显著"、"参与了 XX" —— 这些正是面试官扎进去的地方。
 * 把含糊点连同建议的追问方向一起提取出来,面试官就有了精准的弹药。
 */
import { generateObject, type LanguageModel } from 'ai';
import {
  MAX_PROBES_PER_PROJECT,
  MAX_TECHNOLOGIES_PER_PROJECT,
  MAX_VAGUE_POINTS_PER_PROJECT,
  resumeSchema,
  type Resume,
} from './types';

export interface ExtractResult {
  resume: Resume;
  attempts: number;
  /** 文本被截断了吗(简历通常不长,但保险) */
  truncated: boolean;
}

/** 简历文本上限。按 1 个中文字约 1 token 估算,24000 字符足够任何简历 */
const MAX_CHARS = 24000;

const EXTRACTION_PROMPT = `你是一位资深技术面试官,正在读一份候选人简历,为接下来的面试做准备。

## 你的任务

1. **提取简历里实际写了的信息** —— 项目、经历、技术栈、求职意向。
2. **找出含糊、经不起追问的地方** —— 这是最重要的产出。
3. 为每个含糊点给出一个**具体的追问方向**。

## 绝对红线:不要脑补

**只提取简历里真实写了的内容。**
- 简历没写数据,就不要编造数据(不要写"提升了 30%")
- 简历没写技术选型理由,就不要替候选人补理由
- 简历只写了"参与了",就不要写成"负责了"
- 信息缺失时用 null 或空数组,不要猜

原因:这个结构化结果会被用来驱动面试提问。如果你补全了候选人没做过的事,
面试官就会问一些他根本答不上来的问题,整个产品就失去意义了。

## 什么样算"含糊点"

优先标出这几类信号:

| 简历原话 | 为什么含糊 | 追问方向示例 |
|---|---|---|
| "负责 XX 系统的开发" | 看不出你具体做了什么 | 这个系统里哪部分是你独立完成的? |
| "优化了 XX,效果显著" | 没有指标、没有基线 | "效果显著"具体是多少?改之前和改之后分别是多少? |
| "参与了 XX 项目" | 参与 ≠ 负责,责任边界不清 | 你在其中负责哪一块?团队几个人? |
| "提升了检索准确率" | 没说怎么衡量 | 用什么指标衡量的?测试集多大? |
| 技术名词堆砌(如"精通 RAG、LangChain") | 名词不等于理解 | 你在项目里用 RAG 具体解决了什么问题? |
| "负责性能调优" | 没说瓶颈在哪、怎么定位 | 瓶颈是怎么定位到的?调优后提升了多少? |

**注意**:如果简历写得**确实很具体**(有数据、有方案对比、有明确的个人贡献),
那就如实记录,不要为了凑数硬标含糊点。vaguePoints 可以是空数组。

## 输出要求

- projects 按时间倒序(最近的在前)
- 每条经历的 description 用简历原文的信息,可以整理语句但不要增加事实
- vaguePoints 是**简历里含糊的地方**,不是"这个人能力差"
- suggestedProbes 必须是一个**可以直接问出口的问题**,不是描述

## 输出数量硬性限制(必须遵守)

这一节是部署平台的超时限制逼出来的,不是风格偏好。实测同一份 2 页简历:

| 配置 | 输出 token | 生成耗时 |
|---|---|---|
| 不加限制 | 16,433 | **64.0 秒** ❌ |
| 加下面这些限制 | 3,736 | **18.6 秒** ✅ |

线上同步函数的硬性上限是 **30 秒**,所以必须压住输出量。

- 每段经历的 **vaguePoints 最多 5 条**,只保留最值得追问的
- 每段经历的 **suggestedProbes 最多 4 条**
- 每条**不超过 45 字**;**意思重复的必须合并成一条**
- 不要为了数量列出次要问题;某段经历确实没有含糊之处就留空数组
- description 不超过 150 字;technologies 最多 8 个关键词

## 输出格式

只输出 JSON 对象,不要任何解释文字或 markdown 代码块。`;

export async function extractResume(
  model: LanguageModel,
  rawText: string,
  options: { thinking?: 'enabled' | 'disabled' } = {},
): Promise<ExtractResult> {
  const truncated = rawText.length > MAX_CHARS;
  const text = truncated ? rawText.slice(0, MAX_CHARS) : rawText;

  const result = await generateObject({
    model,
    schema: resumeSchema,
    system: EXTRACTION_PROMPT,
    prompt: `这是一份简历的文本内容,请按 schema 提取:\n\n---\n${text}\n---`,
    providerOptions: {
      // 默认**关闭**思考模式。
      //
      // 实测对比(同一份简历):
      //   开思考 → 推理 token 2,370,总耗时 35.0 秒  ❌ 超过线上 30 秒上限
      //   关思考 → 推理 token     0,总耗时 18.6 秒  ✅ 且含糊点数量更多(22 vs 20)
      //
      // 抽取任务本身不需要多步推理,思考模式只是白白消耗时间预算。
      deepseek: { thinking: { type: options.thinking ?? 'disabled' } },
    },
  });

  return { resume: clampResume(result.object), attempts: 1, truncated };
}

/**
 * 把模型输出截断到预期规模。
 *
 * ## 为什么用代码截断,而不是在 zod schema 里加 .max()
 *
 * DeepSeek 走的是 schema 兼容模式 —— JSON schema 只是给模型的提示,
 * 它并不严格遵守。实测给数组加 `.max(5)` 之后,模型偶尔仍返回 6~7 条,
 * 于是 zod 校验失败,整个请求报错:
 *
 *   "简历解析失败:No object generated: response did not match schema."
 *
 * 这等于把一个"输出略多"的小问题升级成"整份简历解析失败"。
 * 所以 schema 保持宽松,在这里安静地截断 —— 超出部分丢掉即可,
 * 保留的前几条已经是模型认为最值得追问的。
 */
function clampResume(resume: Resume): Resume {
  const clampText = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

  return {
    ...resume,
    overallNote: clampText(resume.overallNote, 120),
    skills: resume.skills.slice(0, 30),
    projects: resume.projects.map((p) => ({
      ...p,
      description: clampText(p.description, 200),
      technologies: p.technologies.slice(0, MAX_TECHNOLOGIES_PER_PROJECT),
      vaguePoints: p.vaguePoints.slice(0, MAX_VAGUE_POINTS_PER_PROJECT).map((v) => clampText(v, 60)),
      suggestedProbes: p.suggestedProbes.slice(0, MAX_PROBES_PER_PROJECT).map((v) => clampText(v, 60)),
    })),
  };
}

/**
 * 把结构化简历压缩成一段摘要,塞进面试官的系统提示词。
 *
 * 为什么要压缩:完整简历每一轮都要带在上下文里,虽然 1M 上下文放得下,
 * 但保持**稳定的前缀**能提高缓存命中率(实测命中比未命中便宜 50 倍)。
 * 摘要比原文短,而且格式固定,对缓存更友好。
 */
export function resumeToPromptBlock(resume: Resume): string {
  const lines: string[] = ['## 候选人简历摘要'];

  if (resume.targetRole) lines.push(`求职意向:${resume.targetRole}`);
  if (resume.education) lines.push(`教育背景:${resume.education}`);
  if (resume.skills.length > 0) lines.push(`技能关键词:${resume.skills.join('、')}`);

  if (resume.projects.length > 0) {
    lines.push('\n### 工作与项目经历(按时间倒序)');
    resume.projects.forEach((p, index) => {
      lines.push(`\n**${index + 1}. ${p.name}**`);
      if (p.organization) lines.push(`- 公司/组织:${p.organization}`);
      if (p.period) lines.push(`- 时间:${p.period}`);
      if (p.role) lines.push(`- 角色:${p.role}`);
      lines.push(`- 做了什么:${p.description}`);
      if (p.technologies.length > 0) lines.push(`- 技术:${p.technologies.join('、')}`);
      if (p.vaguePoints.length > 0) {
        lines.push(`- ⚠️ 简历里含糊、值得深挖的点:`);
        p.vaguePoints.forEach((v) => lines.push(`  - ${v}`));
      }
      if (p.suggestedProbes.length > 0) {
        lines.push(`- 建议追问方向:`);
        p.suggestedProbes.forEach((q) => lines.push(`  - ${q}`));
      }
    });
  }

  if (resume.overallNote) {
    lines.push(`\n### 总体判断\n${resume.overallNote}`);
  }

  return lines.join('\n');
}
