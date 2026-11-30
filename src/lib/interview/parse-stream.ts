/**
 * 流式文本解析
 *
 * 问题:面试官被要求在回复最前面放一个 JSON 判断块(见 prompt.ts 的输出格式约定)。
 * 但界面不能把这段 JSON 展示给候选人。
 *
 * 难点在于**流式输出** —— 文字是一个字一个字来的,所以会出现:
 *   "```json\n{\"score\": 3, \"weak\"   ← 此刻 JSON 还没结束
 *
 * 朴素做法(等流结束再解析)会让候选人在整段时间里看到一堆乱码。
 * 这里的做法:
 *   - 开头不是代码块 → 原样返回(兼容模型不守规矩的情况)
 *   - 代码块还没闭合 → 暂时返回空字符串(界面什么都不显示)
 *   - 代码块闭合了   → 只返回代码块之后的内容(真正的问题)
 *
 * 也就是说:问题会在代码块闭合的那一刻**整段出现**,而不是一个字一个字出现。
 * 这是刻意的取舍 —— 为了不让候选人看到原始 JSON。
 */

/** 判断文本开头是否是一个代码块 */
function startsWithFence(text: string): boolean {
  const head = text.slice(0, 8);
  return /^\s*`{1,3}/.test(head);
}

export interface StreamParseResult {
  /** 应该展示给候选人的文字 */
  question: string;
  /** 是否还在等待 JSON 块结束 */
  pending: boolean;
}

export function parseStreamedText(raw: string): StreamParseResult {
  // 情况一:开头不是代码块。模型没按格式走,原样显示。
  if (!startsWithFence(raw)) {
    return { question: raw, pending: false };
  }

  // 情况二:找闭合的代码块围栏
  const closed = raw.match(/^\s*```[^\n]*\n[\s\S]*?\n\s*```[ \t]*\r?\n?/);
  if (closed) {
    return { question: raw.slice(closed[0].length), pending: false };
  }

  // 情况三:代码块开了但还没闭合。什么都不显示,等它结束。
  return { question: '', pending: true };
}

/**
 * 完整解析(非流式场景):取出 JSON 块和后续文字。
 * 与 interviewer.ts 里的 parseJudgmentBlock 保持一致的思路,
 * 但这里只负责切分,不负责校验 JSON 内容。
 */
export function splitJudgmentBlock(raw: string): { jsonText: string | null; rest: string } {
  const match = raw.match(/^\s*```(?:json)?\s*\n([\s\S]*?)\n\s*```[ \t]*\r?\n?/);
  if (!match) return { jsonText: null, rest: raw };
  return { jsonText: match[1], rest: raw.slice(match[0].length) };
}
