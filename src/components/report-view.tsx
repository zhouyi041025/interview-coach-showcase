'use client';

import type { InterviewReport } from '@/lib/report/types';
import type { ModelUsage } from '@/lib/cost/usage';
import { formatCost, formatTokens, summarizeUsage } from '@/lib/cost/usage';
import { DIMENSIONS } from '@/lib/interview/rubric';

const PRIORITY_STYLES: Record<string, { label: string; className: string }> = {
  high: { label: '优先解决', className: 'border-red-200 bg-red-50 text-red-800' },
  medium: { label: '值得改进', className: 'border-amber-200 bg-amber-50 text-amber-800' },
  low: { label: '可以留意', className: 'border-zinc-200 bg-zinc-50 text-zinc-700' },
};

/** 把 1-5 分映射成一个宽度百分比 */
const scoreWidth = (score: number) => `${Math.max(0, Math.min(100, (score / 5) * 100))}%`;

/** 分数对应的颜色 */
function scoreColor(score: number): string {
  if (score >= 4.5) return 'bg-zinc-900';
  if (score >= 3.5) return 'bg-zinc-800';
  if (score >= 2.5) return 'bg-zinc-700';
  if (score >= 1.5) return 'bg-zinc-600';
  return 'bg-zinc-500';
}

/**
 * 面试报告
 *
 * 展示顺序是刻意安排的:总评 → 维度 → 改进项 → 复习计划 → 面试官留言。
 *
 * 为什么把"改进项"放在"亮点"前面:
 *   用户来练面试是为了找出问题,不是为了听表扬。
 *   亮点放在后面,是为了让报告结尾不至于太丧 —— 但重心在改进项上。
 */
export function ReportView({
  report,
  usage,
  onRestart,
}: {
  report: InterviewReport;
  /** 这场面试的 token 用量。为空时不显示成本区块。 */
  usage?: ModelUsage[];
  onRestart: () => void;
}) {
  // 按 DIMENSIONS 的顺序展示,保证界面上维度顺序稳定(模型的输出顺序可能不同)
  const orderedDimensions = DIMENSIONS.map((dimension) => {
    const found = report.dimensions.find((d) => d.id === dimension.id);
    return found
      ? { ...found, weight: dimension.weight }
      : { id: dimension.id, name: dimension.name, score: 3, evidence: '本次面试未涉及', weight: dimension.weight };
  });

  const sortedGaps = [...report.gaps].sort((a, b) => {
    const order = { high: 0, medium: 1, low: 2 };
    return order[a.priority] - order[b.priority];
  });

  return (
    <div className="space-y-6 pb-8">
      {/* 总评 */}
      <div className="report-overview p-5 sm:p-6">
        <p className="mb-2 text-xs font-semibold tracking-widest text-zinc-900">面试总评</p>
        <div className="flex flex-wrap items-baseline gap-3">
          <span className={'text-3xl font-semibold ' + (report.overallScore >= 3.5 ? 'text-zinc-950' : report.overallScore >= 2.5 ? 'text-zinc-800' : 'text-zinc-700')}>
            {report.overallScore.toFixed(1)}
          </span>
          <span className="text-sm text-zinc-400">/ 5</span>
          <span className="ml-2 text-sm font-medium text-zinc-700">{report.headline}</span>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-zinc-600">{report.summary}</p>
      </div>

      {/* 能力画像 */}
      <div>
        <h2 className="mb-3.5 text-lg font-semibold tracking-tight text-zinc-950">能力画像</h2>
        <div className="space-y-4">
          {orderedDimensions.map((dimension) => (
            <div key={dimension.id}>
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-medium text-zinc-700">
                  {dimension.name}
                  <span className="ml-1.5 text-xs text-zinc-400">
                    权重 {Math.round(dimension.weight * 100)}%
                  </span>
                </span>
                <span className="font-medium text-zinc-600">
                  {dimension.score.toFixed(1)}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                <div
                  className={'h-full rounded-full ' + scoreColor(dimension.score)}
                  style={{ width: scoreWidth(dimension.score) }}
                />
              </div>
              {dimension.evidence && (
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-500">
                  {dimension.evidence}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 改进项 —— 报告的核心价值 */}
      {sortedGaps.length > 0 && (
        <div>
          <h2 className="mb-3.5 text-lg font-semibold tracking-tight text-zinc-950">
            需要改进的地方({sortedGaps.length} 项,按优先级排序)
          </h2>
          <div className="space-y-3.5">
            {sortedGaps.map((gap, index) => {
              const style = PRIORITY_STYLES[gap.priority] ?? PRIORITY_STYLES.medium;
              return (
                <div key={index} className={'rounded-lg border p-4 text-sm ' + style.className}>
                  <div className="flex items-center gap-2.5">
                    <span className="rounded border border-current px-2 py-0.5 text-xs">
                      {style.label}
                    </span>
                    <span className="font-medium">{gap.issue}</span>
                  </div>
                  <p className="mt-2.5 leading-relaxed opacity-90">
                    <span className="opacity-70">面试中的证据:</span>
                    {gap.evidence}
                  </p>
                  <p className="mt-2 leading-relaxed">
                    <span className="opacity-70">下次这样做:</span>
                    {gap.action}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 亮点 */}
      {report.strengths.length > 0 && (
        <div>
          <h2 className="mb-3.5 text-lg font-semibold tracking-tight text-zinc-950">做对的地方</h2>
          <ul className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm leading-relaxed text-emerald-900">
            {report.strengths.map((strength, index) => (
              <li key={index} className="flex gap-2">
                <span className="text-emerald-600">·</span>
                <span>{strength}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 复习计划 */}
      {report.studyPlan.length > 0 && (
        <div>
          <h2 className="mb-3.5 text-lg font-semibold tracking-tight text-zinc-950">接下来该补什么</h2>
          <ol className="space-y-2.5 text-sm leading-relaxed text-zinc-700">
            {report.studyPlan.map((item, index) => (
              <li key={index} className="flex gap-2.5">
                <span className="shrink-0 font-medium text-zinc-400">{index + 1}.</span>
                <span>{item}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* 面试官留言 */}
      {report.closingNote && (
        <div className="rounded-lg border-l-2 border-zinc-300 bg-zinc-50 p-4 text-sm italic leading-relaxed text-zinc-600">
          {report.closingNote}
        </div>
      )}

      {/* 这场面试花了多少钱 */}
      {usage && usage.length > 0 && <CostBlock usage={usage} />}

      <div className="flex gap-3 border-t pt-4">
        <button
          onClick={onRestart}
          className="rounded bg-zinc-900 px-4 py-2 text-sm text-white"
        >
          再练一场
        </button>
        <p className="self-center text-xs text-zinc-500">
          这场面试已存入历史,下次练完可以对比进步
        </p>
      </div>
    </div>
  );
}

/**
 * 成本区块
 *
 * 为什么把成本展示给用户(而不是只记在后台):
 *   这是 AI 应用开发者必须有的意识 —— 一个不知道每次调用花多少钱的应用,
 *   是无法决定"该不该上"的。对用户来说,这也是一个直观的"AI 应用成本感"。
 *
 * 顺便展示缓存命中率:它是"提示词前缀是否稳定"的直接指标,
 * 也是这个项目里最容易被忽略的一个优化点(实测缓存命中比未命中便宜 50 倍)。
 */
function CostBlock({ usage }: { usage: ModelUsage[] }) {
  const summary = summarizeUsage(usage);

  return (
    <details className="rounded-lg border border-zinc-200 p-3 text-xs">
      <summary className="cursor-pointer text-zinc-600">
        这场面试的技术开销(点开看)
      </summary>
      <div className="mt-3 space-y-2">
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-zinc-600">
          <span>模型调用次数</span>
          <span className="text-right text-zinc-800">
            {usage.reduce((s, u) => s + u.calls, 0)} 次
          </span>

          <span>输入 token</span>
          <span className="text-right text-zinc-800">{formatTokens(summary.totalInputTokens)}</span>

          <span>输出 token</span>
          <span className="text-right text-zinc-800">{formatTokens(summary.totalOutputTokens)}</span>

          <span>提示词缓存命中率</span>
          <span className="text-right text-zinc-800">
            {(summary.cacheHitRate * 100).toFixed(1)}%
          </span>

          <span>估算成本(非高峰)</span>
          <span className="text-right font-medium text-zinc-900">
            {formatCost(summary.estimatedCostUsd)}
          </span>

          <span>估算成本(高峰时段上限)</span>
          <span className="text-right text-zinc-500">
            {formatCost(summary.estimatedCostUsdPeak)}
          </span>
        </div>

        <p className="leading-relaxed text-zinc-400">
          缓存命中率越高说明提示词前缀越稳定 —— 实测缓存命中的输入比未命中
          <strong>便宜 50 倍</strong>。这是本项目刻意设计的一点:简历摘要和身份设定
          放在提示词前部且保持不变。
        </p>
      </div>
    </details>
  );
}
