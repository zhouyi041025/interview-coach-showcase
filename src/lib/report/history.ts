/**
 * 面试历史(浏览器本地存储)
 *
 * 为什么用 localStorage 而不是数据库:
 *   第 1 周就定了"第一版不碰数据库"的范围决策,目的是把部署复杂度降到零。
 *   历史记录是单设备、单用户的数据,localStorage 完全够用。
 *
 * 什么时候需要升级成数据库:
 *   当出现"换台电脑想看到历史"或"想分享给朋友看"的需求时。
 *   那时把这个文件的接口保持不动、只换实现即可。
 *
 * ⚠️ 所有读写都做了容错:localStorage 可能被禁用(隐私模式)、可能写满配额、
 * 里面的数据可能是旧版本格式。任何一种情况都不该让应用崩掉。
 */
import {
  HISTORY_STORAGE_KEY,
  interviewRecordSchema,
  MAX_HISTORY_RECORDS,
  type InterviewRecord,
} from './types';

/** 读取全部历史记录。任何异常都返回空数组 —— 历史读不到不该影响面试。 */
export function loadHistory(): InterviewRecord[] {
  if (typeof window === 'undefined') return [];

  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    // 逐条校验:旧版本格式或损坏的记录直接跳过,不拖垮整份历史
    const valid: InterviewRecord[] = [];
    for (const item of parsed) {
      const result = interviewRecordSchema.safeParse(item);
      if (result.success) valid.push(result.data);
    }
    return valid;
  } catch {
    return [];
  }
}

/** 保存一条记录。返回是否成功(配额满或隐私模式会失败)。 */
export function saveRecord(record: InterviewRecord): boolean {
  if (typeof window === 'undefined') return false;

  try {
    const history = loadHistory();
    // 新的在前。超出上限时丢掉最旧的。
    const next = [record, ...history].slice(0, MAX_HISTORY_RECORDS);
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

/** 清空历史 */
export function clearHistory(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    /* 清不掉也无所谓 */
  }
}

/** 生成本地唯一的记录 id。不用 crypto.randomUUID 是为了兼容旧浏览器。 */
export function makeRecordId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export interface TrendPoint {
  recordId: string;
  completedAt: string;
  overallScore: number;
  /** 各维度分数,按维度 id 索引 */
  dimensionScores: Record<string, number>;
  questionCount: number;
}

/** 把历史记录转成趋势数据点(按时间正序,方便画图) */
export function toTrendPoints(history: InterviewRecord[]): TrendPoint[] {
  return [...history]
    .reverse()
    .map((record) => ({
      recordId: record.id,
      completedAt: record.completedAt,
      overallScore: record.report.overallScore,
      dimensionScores: Object.fromEntries(
        record.report.dimensions.map((d) => [d.id, d.score]),
      ),
      questionCount: record.questionCount,
    }));
}

/**
 * 比较最近两次面试,算出变化。
 *
 * 为什么只比最近两次而不是画完整曲线:
 *   用户练到第 5 次时,一条 5 个点的折线远不如一句话
 *   "比上次进步了 0.8 分,主要在项目深度上" 有用。
 *   完整曲线可以在展示层从 toTrendPoints 拿到。
 */
export interface Comparison {
  previous: TrendPoint;
  current: TrendPoint;
  overallDelta: number;
  /** 变化最大的维度(进步或退步) */
  mostImproved: { name: string; delta: number } | null;
  mostRegressed: { name: string; delta: number } | null;
}

export function compareLastTwo(
  history: InterviewRecord[],
  dimensionNames: Record<string, string>,
): Comparison | null {
  const points = toTrendPoints(history);
  if (points.length < 2) return null;

  const previous = points[points.length - 2];
  const current = points[points.length - 1];

  const deltas: Array<{ id: string; name: string; delta: number }> = [];
  for (const [id, score] of Object.entries(current.dimensionScores)) {
    const before = previous.dimensionScores[id];
    if (before === undefined) continue;
    deltas.push({ id, name: dimensionNames[id] ?? id, delta: score - before });
  }

  const sorted = [...deltas].sort((a, b) => b.delta - a.delta);
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];

  return {
    previous,
    current,
    overallDelta: Math.round((current.overallScore - previous.overallScore) * 10) / 10,
    mostImproved: best && best.delta > 0 ? { name: best.name, delta: best.delta } : null,
    mostRegressed: worst && worst.delta < 0 ? { name: worst.name, delta: worst.delta } : null,
  };
}
