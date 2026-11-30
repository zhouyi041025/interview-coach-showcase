/**
 * 面试进度状态机
 *
 * ## 为什么状态放在前端,而不是服务端
 *
 * 直觉上状态应该存在服务器。但这有三条硬理由让它行不通(或代价太高):
 *
 * 1. **部署目标是无服务器环境**。Vercel 上每个请求可能落在不同的实例上,
 *    模块级的内存 Map 会随机丢状态 —— 表现为"面试问着问着突然忘了之前聊过什么"。
 *    这种 bug 在本地开发时**完全复现不出来**(只有一个实例)。
 *
 * 2. **不引入数据库**是第 1 周就定下的范围决策。为了状态机破例不划算。
 *
 * 3. **提示词缓存**。实测发现 DeepSeek 的缓存命中比未命中**便宜 50 倍**。
 *    状态放在提示词里意味着系统提示词每轮都在变 → 缓存永远打不中。
 *
 * ## 所以:状态由前端持有,每轮随请求回传
 *
 * 这意味着状态是**客户端可信**的,理论上可以被篡改。但这里的威胁模型很轻:
 * 篡改自己的面试进度没有任何收益,而且这是单用户练习工具。
 * 如果将来要做正式测评,再把这个模块搬到服务端存储即可 ——
 * 状态迁移逻辑已经全部集中在这个文件里,替换成本很低。
 */
import {
  initialState,
  MAX_PROBE_PER_TOPIC,
  TARGET_QUESTION_COUNT,
  type InterviewState,
  type Judgment,
  type Phase,
} from './types';
import { accumulateUsage, emptyUsage, type ModelUsage, type RawUsage } from '@/lib/cost/usage';

/**
 * 根据下一阶段的目标题量决定阶段。
 *
 * 推进的节奏(目标 8 题):
 *   opening   0-1 题   开场
 *   project   1-5 题   项目深挖(重头戏,占一半)
 *   technical 6-7 题   技术原理
 *   closing   8 题     反问环节
 *
 * 注意:阶段只是给提示词层的一个提示(见 prompt.ts 的 progressLayer),
 * 不强制推进 — 面试官可以自行判断是否该换话题或进入反问环节。
 */
function phaseForQuestionCount(count: number): Phase {
  if (count < 1) return 'opening';
  if (count < 6) return 'project';
  if (count < TARGET_QUESTION_COUNT) return 'technical';
  return 'closing';
}

/**
 * 把一次调用的用量累加进状态的用量列表。
 *
 * 为什么按模型分组:将来可能只把"最终评分"这一步切到更强的模型(第 1 周
 * 就在 PLAN.md 里留了这个杠杆)。按模型分开记,才能看出那一步值不值。
 */
export function addUsage(
  current: ModelUsage[],
  raw: RawUsage | undefined,
  model: string,
): ModelUsage[] {
  if (!raw) return current;

  const index = current.findIndex((u) => u.model === model);
  if (index === -1) {
    return [...current, accumulateUsage(emptyUsage(model), raw, model)];
  }

  const next = [...current];
  next[index] = accumulateUsage(current[index], raw, model);
  return next;
}

/**
 * 推进一轮状态。
 *
 * @param state     本轮开始前的状态
 * @param judgment  面试官这一轮输出的判断块(可能为 null,表示模型没按格式输出)
 * @param usage     本轮调用的 token 用量(可选,用于成本核算)
 * @returns 推进后的新状态
 */
export function advanceState(
  state: InterviewState,
  judgment: Judgment | null,
  usage?: { raw: RawUsage | undefined; model: string },
): InterviewState {
  const nextUsage = usage ? addUsage(state.usage ?? [], usage.raw, usage.model) : (state.usage ?? []);

  // 模型没按格式输出判断块时,至少把题数往上加,不让面试卡住
  if (!judgment) {
    const questionCount = state.questionCount + 1;
    return {
      ...state,
      questionCount,
      phase: phaseForQuestionCount(questionCount),
      usage: nextUsage,
    };
  }

  const questionCount = state.questionCount + 1;
  const topicChanged = judgment.topicChanged || judgment.topic !== state.currentTopic;

  // 换话题就重置追问计数;同一话题继续则累加
  const probeCountForTopic = topicChanged ? 0 : state.probeCountForTopic + 1;

  // ⚠️ score = 0 表示"这一轮没有可评估的回答"(例如开场第一轮),
  // 不能计入评估记录 —— 否则均分会被这些 0 分拉低。
  const assessments =
    judgment.score > 0 ? [...state.assessments, judgment] : state.assessments;

  return {
    phase: phaseForQuestionCount(questionCount),
    questionCount,
    currentTopic: judgment.topic || state.currentTopic,
    probeCountForTopic,
    assessments,
    usage: nextUsage,
  };
}

/** 面试进度百分比,给进度条用 */
export function progressPercent(state: InterviewState): number {
  return Math.min(100, Math.round((state.questionCount / TARGET_QUESTION_COUNT) * 100));
}

export { initialState };
