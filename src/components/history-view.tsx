'use client';

import { DIMENSIONS } from '@/lib/interview/rubric';
import { MODE_LABELS } from '@/lib/interview/types';
import type { Comparison, TrendPoint } from '@/lib/report/history';
import type { InterviewRecord } from '@/lib/report/types';

/** 从 rubric 的维度定义生成 id → 名称的映射 */
const DIMENSION_NAMES: Record<string, string> = Object.fromEntries(
  DIMENSIONS.map((d) => [d.id, d.name]),
);

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/**
 * 历史与趋势
 *
 * 设计取舍:**不画折线图,先给一句话结论。**
 *
 * 用户练到第 5 次时,一条 5 个点的折线远不如
 * "比上次进步了 0.8 分,主要进步在项目深度" 有用。
 * 完整曲线需要时再看下面的列表。
 */
export function HistoryView({
  history,
  trend,
  comparison,
  onClear,
}: {
  history: InterviewRecord[];
  trend: TrendPoint[];
  comparison: Comparison | null;
  onClear: () => void;
}) {
  if (history.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-9 text-center text-sm text-zinc-600">
        还没有历史记录。练完一场面试后,这里会显示进步趋势。
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 趋势结论 */}
      {comparison ? (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs">
          <div className="text-sm font-medium text-zinc-800">
            比上次
            <span
              className={
                'ml-1 ' +
                (comparison.overallDelta > 0
                  ? 'text-emerald-600'
                  : comparison.overallDelta < 0
                    ? 'text-red-600'
                    : 'text-zinc-500')
              }
            >
              {comparison.overallDelta > 0 ? '+' : ''}
              {comparison.overallDelta.toFixed(1)} 分
            </span>
          </div>
          <p className="mt-1.5 leading-relaxed text-zinc-600">
            上次 {comparison.previous.overallScore.toFixed(1)} 分 → 这次{' '}
            {comparison.current.overallScore.toFixed(1)} 分
            {comparison.mostImproved && (
              <>;进步最明显的是<strong>{comparison.mostImproved.name}</strong>
              (+{comparison.mostImproved.delta.toFixed(1)})</>
            )}
            {comparison.mostRegressed && (
              <>;<strong>{comparison.mostRegressed.name}</strong>退了一点(
              {comparison.mostRegressed.delta.toFixed(1)})</>
            )}
            {!comparison.mostImproved && !comparison.mostRegressed && ';各维度基本持平'}
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-600">
          这是第 {history.length} 场记录。再练一场就能看到进步对比。
        </div>
      )}

      {/* 分数走势(用简单的条形,不引入图表库) */}
      <div>
        <h3 className="mb-2 text-xs font-medium text-zinc-700">总分走势</h3>
        <div className="space-y-1.5">
          {trend.map((point, index) => (
            <div key={point.recordId} className="flex items-center gap-2 text-xs">
              <span className="w-6 shrink-0 text-zinc-400">#{index + 1}</span>
              <div className="h-3 flex-1 overflow-hidden rounded-sm bg-zinc-100">
                <div
                  className={
                    'h-full rounded-sm ' +
                    (point.overallScore >= 3.5
                      ? 'bg-emerald-400'
                      : point.overallScore >= 2.5
                        ? 'bg-amber-400'
                        : 'bg-red-400')
                  }
                  style={{ width: `${(point.overallScore / 5) * 100}%` }}
                />
              </div>
              <span className="w-8 shrink-0 text-right text-zinc-600">
                {point.overallScore.toFixed(1)}
              </span>
              <span className="w-24 shrink-0 text-right text-zinc-400">
                {formatDate(point.completedAt)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 明细列表 */}
      <div>
        <h3 className="mb-2 text-xs font-medium text-zinc-700">历史记录</h3>
        <div className="space-y-1.5">
          {history.map((record) => (
            <div key={record.id} className="rounded border border-zinc-200 px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="text-zinc-400">{formatDate(record.completedAt)}</span>
                <span className="text-zinc-600">{MODE_LABELS[record.mode]}</span>
                <span className="text-zinc-500">{record.questionCount} 题</span>
                {record.usedResume && <span className="text-zinc-400">用了简历</span>}
                <span className="ml-auto font-medium text-zinc-700">
                  {record.report.overallScore.toFixed(1)} 分
                </span>
              </div>
              <p className="mt-1 text-zinc-500">{record.report.headline}</p>
            </div>
          ))}
        </div>
      </div>

      <button
        onClick={onClear}
        className="text-xs text-zinc-400 underline hover:text-red-600"
      >
        清空历史记录
      </button>
    </div>
  );
}

export { DIMENSION_NAMES };
