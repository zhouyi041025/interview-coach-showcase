/**
 * 面试报告生成
 *
 * 这是整场面试的"结算"。数据来源有三块,缺一不可:
 *   1. **逐轮评估记录**(state.assessments)—— 面试过程中每一轮的分数和薄弱点
 *   2. **完整对话记录** —— 用来引用候选人原话作为证据
 *   3. **简历摘要**(如果有)—— 用来对照"简历上写的"和"实际讲出来的"
 *
 * 关键纪律:**报告必须基于真实发生过的对话,不许凭空发挥。**
 * 一份编造出"你在项目中展现了良好的团队协作"的报告,比没有报告更糟 ——
 * 因为用户会拿它去改自己的准备方向。
 *
 * 这也是为什么生成报告时**开启 thinking 并调到 max**:
 * 报告只生成一次,用户愿意等,要的是判断质量。
 * (对比:面试问答必须关闭 thinking 才能保证亚秒级响应。)
 */
import { generateObject, type LanguageModel, type ModelMessage } from 'ai';
import { DIMENSIONS, RUBRIC } from '@/lib/interview/rubric';
import { MODE_LABELS, PHASE_LABELS, type InterviewState, type Mode } from '@/lib/interview/types';
import { reportSchema, type InterviewReport } from './types';

export interface GenerateReportOptions {
  model: LanguageModel;
  state: InterviewState;
  mode: Mode;
  /** 完整的对话记录(用于提取证据) */
  messages: ModelMessage[];
  /** 简历摘要(如果有) */
  resumeBlock?: string | null;
}

/** 构建报告生成的系统提示词 */
function buildReportSystemPrompt(state: InterviewState, mode: Mode): string {
  const dimensionList = DIMENSIONS.map(
    (d) => `- **${d.id}**(${d.name},权重 ${d.weight * 100}%):${d.hint}`,
  ).join('\n');

  // 把面试中途攒下的逐轮评估整理成结构化输入。
  // 这是报告最重要的依据 —— 它比让模型重新读一遍对话更可靠,
  // 因为那些判断是每一轮当场做出的,没有受到后续对话的干扰。
  const assessmentLog =
    state.assessments.length > 0
      ? state.assessments
          .map(
            (a, i) =>
              `${i + 1}. [${a.score}/5] 薄弱点:${a.weakPoint}\n   当场点评:${a.comment}`,
          )
          .join('\n')
      : '(没有逐轮评估记录)';

  return `你是一位负责出具面试复盘报告的技术面试官。面试已经结束,现在你要写一份**对候选人有实际帮助**的报告。

${RUBRIC}

## 本次面试的客观数据

- 面试模式:${MODE_LABELS[mode]}
- 共问了 ${state.questionCount} 个问题
- 深挖过的话题:${state.currentTopic ?? '(未记录)'}
- 最终阶段:${PHASE_LABELS[state.phase]}

### 逐轮评估记录(这是你写报告的主要依据)

${assessmentLog}

## 评分维度

${dimensionList}

## 写报告的硬性纪律

1. **只根据真实发生的对话写,不许编造。**
   如果对话里没有体现出团队协作,就不要写"展现了良好的协作能力"。
   宁可说得少,不能说假话 —— 用户会拿这份报告去改自己的准备方向。

2. **每条改进项都要有证据。**
   evidence 字段必须引用候选人说过的话、或者简历上写的内容。
   写"表达不够清晰"是废话;写"'效果还不错'这句话没有给出任何指标"才有用。

3. **action 必须是可执行的动作,不能是空话。**
   ❌ "多练习表达"
   ✅ "下次讲项目时,把'效果还不错'换成一个具体数字,并说清这个数字是怎么测出来的"

4. **亮点也要具体。** "表现不错"没有价值;
   "你能主动说出 BM25 对法条编号这类精确匹配更好,这说明你真的踩过坑" 才有价值。

5. **studyPlan 要针对本次暴露的短板**,不要给通用的学习清单。

6. 如果候选人在某个维度上确实没有展现出相关信息,给 3 分并说明"面试中未涉及",
   不要凭空给高分也不要凭空扣分。

## 语气

直接、诚实、有建设性。这是一份复盘,不是安慰信,但也不必刻薄 ——
目标是让他知道下一步该做什么。`;
}

export async function generateReport({
  model,
  state,
  mode,
  messages,
  resumeBlock,
}: GenerateReportOptions): Promise<InterviewReport> {
  const system = buildReportSystemPrompt(state, mode);

  // 把简历摘要作为最后一条系统补充信息塞进对话,
  // 这样模型能对照"简历上写的"和"实际讲出来的"
  const reportMessages: ModelMessage[] = [
    ...messages,
    {
      role: 'user',
      content: resumeBlock
        ? `面试结束。请出具报告。\n\n以下是候选人简历的结构化摘要,供你对照"简历上写的"与"实际讲出来的"是否一致:\n\n${resumeBlock}`
        : '面试结束。请出具报告。(本次面试没有使用简历)',
    },
  ];

  const result = await generateObject({
    model,
    schema: reportSchema,
    system,
    messages: reportMessages,
    providerOptions: {
      // 报告只生成一次,要的是判断质量 → 开启思考并拉满
      deepseek: { thinking: { type: 'enabled' }, reasoningEffort: 'max' },
    },
  });

  return result.object;
}
