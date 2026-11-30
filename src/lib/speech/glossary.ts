/**
 * 技术术语表 —— 用来对抗语音识别的错字
 *
 * ## 为什么需要这个
 *
 * 浏览器原生的语音识别是为**日常对话**训练的,对 AI 工程术语很不友好。
 * 实测和常见情况:识别结果里会出现根本不存在的词,或者把术语换成发音相近的常用词。
 *
 * 典型例子:
 *   "向量库"  →  "向量苦" / "向量裤"
 *   "召回率"  →  "招回率" / "找回率"
 *   "BM25"   →  "B M 二十五" / "bm 二五"
 *   "RAG"    →  "rag" / "拉格" / "R A G"
 *   "微调"    →  "微条" / "危调"
 *
 * 面试官看到这些乱码时,如果不知道正确的词是什么,可能会:
 *   1. 以为候选人说错了技术概念(不公平地扣分)
 *   2. 完全看不懂候选人在说什么(追问跑偏)
 *
 * 这份术语表就是给面试官的"翻译对照"。
 *
 * ## ⚠️ 重要的设计原则:只在明显是识别错误时才纠正
 *
 * 这份表**不能**变成"把候选人的话往正确方向改写"。
 * 如果一个词本身就是个合法的技术词(比如候选人真的说了"分词"),
 * 那就照他说的理解,不要替换成表里的词。
 *
 * 只有当**那个词根本不存在或者是明显乱码**时,才按表里最接近的术语理解。
 */

/** 术语 + 它常见的错误识别形态 */
export interface GlossaryEntry {
  /** 正确的术语 */
  term: string;
  /** 常见的错误识别(发音相近的乱码或近音词) */
  misrecognitions: string[];
}

/**
 * 默认术语表:AI 应用开发岗位的高频词。
 *
 * 这张表是**可编辑的** —— 用户在自己的练习中发现新的错法时加进来即可
 * (见 docs/VOICE-INPUT.md 的"怎么加自己的术语")。
 */
export const DEFAULT_GLOSSARY: GlossaryEntry[] = [
  // ---- 检索与 RAG ----
  { term: '向量库', misrecognitions: ['向量苦', '向量裤', '向量酷', '向亮库'] },
  { term: '向量化', misrecognitions: ['向量话', '向亮化'] },
  { term: '召回率', misrecognitions: ['招回率', '找回率', '召汇率'] },
  { term: '准确率', misrecognitions: ['准却率', '准确绿'] },
  { term: '检索', misrecognitions: ['检查', '剪索', '检索所'] },
  { term: '切块', misrecognitions: ['切快', '且块', '切愧'] },
  { term: '重排', misrecognitions: ['重拍', '虫排'] },
  { term: '嵌入', misrecognitions: ['潜入', '欠入'] },
  { term: '语料', misrecognitions: ['雨料', '与料'] },
  { term: '知识库', misrecognitions: ['知识苦', '知识裤'] },
  { term: '幻觉', misrecognitions: ['换觉', '唤起', '患觉'] },
  { term: '提示词', misrecognitions: ['提示瓷', '提示此'] },

  // ---- 英文术语(识别常按字母逐个念) ----
  { term: 'RAG', misrecognitions: ['rag', '拉格', 'R A G', '二 A G'] },
  { term: 'BM25', misrecognitions: ['B M 二十五', 'bm 二五', '比 M 二五'] },
  { term: 'embedding', misrecognitions: ['embed 定', 'enbeding', '因贝丁'] },
  { term: 'prompt', misrecognitions: ['prom', '扑朗普特', '普朗普特'] },
  { term: 'token', misrecognitions: ['托肯', '偷肯', '头肯'] },
  { term: 'API', misrecognitions: ['A P I', '阿皮', 'A 批 I'] },
  { term: 'Agent', misrecognitions: ['agent', '阿甄特', 'A 真特'] },
  { term: 'LangChain', misrecognitions: ['lang chain', '朗链', '兰链'] },
  { term: 'Fine-tuning', misrecognitions: ['fine tuning', '翻调优', '范 tuning'] },

  // ---- 模型与训练 ----
  { term: '微调', misrecognitions: ['微条', '危调', '威调'] },
  { term: '推理', misrecognitions: ['推里', '推力'] },
  { term: '上下文', misrecognitions: ['上下温', '上下问'] },
  { term: '缓存', misrecognitions: ['换存', '缓村'] },
  { term: '并发', misrecognitions: ['病发', '并法'] },
  { term: '延迟', misrecognitions: ['研迟', '言迟'] },
  { term: '吞吐', misrecognitions: ['吞土', '吞兔'] },

  // ---- 工程与架构 ----
  { term: '异步', misrecognitions: ['一部', '异部'] },
  { term: '降级', misrecognitions: ['讲级', '降机'] },
  { term: '兜底', misrecognitions: ['都底', '斗底'] },
  { term: '灰度', misrecognitions: ['辉度', '回度'] },
  { term: '熔断', misrecognitions: ['容断', '融断'] },
  { term: '限流', misrecognitions: ['线流', '现流'] },
  { term: '评测集', misrecognitions: ['平测集', '评测级'] },
  { term: '基线', misrecognitions: ['机线', '基县'] },
  { term: '指标', misrecognitions: ['指表', '只标'] },
];

/**
 * 把术语表渲染成给模型看的对照表。
 *
 * 只输出有错法的条目 —— 表里可能有些术语没有登记常见错法,
 * 那些对模型没有帮助,不占提示词。
 */
export function renderGlossary(entries: GlossaryEntry[] = DEFAULT_GLOSSARY): string {
  const useful = entries.filter((e) => e.misrecognitions.length > 0);
  if (useful.length === 0) return '';

  const lines = useful.map((e) => {
    const wrong = e.misrecognitions.map((m) => `「${m}」`).join('、');
    return `- ${wrong} → 应当是「${e.term}」`;
  });

  return lines.join('\n');
}

/** 统计表里的术语数量(给界面显示用) */
export function glossarySize(entries: GlossaryEntry[] = DEFAULT_GLOSSARY): number {
  return entries.length;
}
