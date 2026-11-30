'use client';

import type { Assessment, Mode } from '@/lib/interview/types';

/** 评估数据部件的形状(与 interviewer.ts 里写出的结构一致) */
export type AssessmentPart =
  | { status: 'loading' }
  | { status: 'done'; assessment: Partial<Assessment> }
  | { status: 'error'; message: string };

/** 分数对应的配色。刻意用"暖色=差、冷色=好",而不是笼统的红绿二分。 */
const SCORE_STYLES: Record<number, { badge: string; bar: string }> = {
  1: { badge: 'bg-red-50 text-red-700 border-red-200', bar: 'bg-red-400' },
  2: { badge: 'bg-orange-50 text-orange-700 border-orange-200', bar: 'bg-orange-400' },
  3: { badge: 'bg-amber-50 text-amber-700 border-amber-200', bar: 'bg-amber-400' },
  4: { badge: 'bg-lime-50 text-lime-700 border-lime-200', bar: 'bg-lime-500' },
  5: { badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', bar: 'bg-emerald-500' },
};

/** 档位标签要和 rubric.ts 里的判据一致 —— 改那边记得改这边 */
const SCORE_LABELS: Record<number, string> = {
  1: '泛泛而谈',
  2: '有做法,无理由',
  3: '有理由,缺取舍',
  4: '有取舍,缺踩坑',
  5: '完整工程叙事',
};

/**
 * 评估卡片
 *
 * ## 关键设计决策(已在规划阶段确认)
 *
 * - **严格模式不显示分数。** 真实面试不会告诉你"这题 7 分",
 *   过程中给分会让人为了分数表演,而且打断沉浸感。分数留到结束报告。
 * - **陪练模式每轮立刻显示。** 陪练的价值就是即时纠偏。
 *
 * ## 视觉上的取舍
 *
 * 面试官的问题是界面主角,所以这张卡片刻意做得"轻" —— 细边框、浅背景、
 * 小字号,不抢问题的视觉重量。但分数用色块强调,因为它是最需要一眼看到的信息。
 */
export function AssessmentCard({ part, mode }: { part: AssessmentPart; mode: Mode | null }) {
  const showScore = mode === 'coach';

  if (part.status === 'loading') {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-dashed border-zinc-200 px-4 py-3 text-sm text-zinc-500">
        <span className="flex gap-1">
          <span className="inline-block h-1 w-1 animate-bounce rounded-full bg-zinc-300" />
          <span
            className="inline-block h-1 w-1 animate-bounce rounded-full bg-zinc-300"
            style={{ animationDelay: '150ms' }}
          />
          <span
            className="inline-block h-1 w-1 animate-bounce rounded-full bg-zinc-300"
            style={{ animationDelay: '300ms' }}
          />
        </span>
        {showScore ? '正在评估这一轮…' : '面试官正在记录…'}
      </div>
    );
  }

  if (part.status === 'error') {
    return (
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-500">
        {part.message}
      </div>
    );
  }

  const { assessment } = part;
  const score = assessment.score;
  const style = typeof score === 'number' ? SCORE_STYLES[score] : undefined;

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
      {/* 分数条 */}
      {showScore && typeof score === 'number' ? (
        <div className="flex items-center gap-3 border-b border-zinc-100 bg-zinc-50/60 px-4 py-2.5">
          <span
            className={`rounded-md border px-2 py-0.5 text-sm font-semibold tabular-nums ${
              style?.badge ?? 'border-zinc-200 bg-zinc-50 text-zinc-700'
            }`}
          >
            {score}/5
          </span>
          <span className="text-sm font-medium text-zinc-600">
            {SCORE_LABELS[score] ?? ''}
          </span>
          {/* 一条极细的进度条,让分数有"刻度感"而不只是数字 */}
          <span className="ml-auto flex h-1.5 w-20 overflow-hidden rounded-full bg-zinc-200">
            <span
              className={`h-full rounded-full ${style?.bar ?? 'bg-zinc-400'}`}
              style={{ width: `${(score / 5) * 100}%` }}
            />
          </span>
        </div>
      ) : (
        <div className="border-b border-zinc-100 bg-zinc-50/60 px-4 py-2.5 text-sm text-zinc-500">
          本轮已记录 · 分数将在结束报告里给出
        </div>
      )}

      <div className="space-y-3 px-4 py-3.5">
        {assessment.comment && (
          <p className="text-sm leading-relaxed text-zinc-700">{assessment.comment}</p>
        )}

        {/* 薄弱点只在陪练模式显示 —— 严格模式要让候选人靠自己意识到问题 */}
        {showScore && assessment.weakPoint && (
          <div className="rounded-lg bg-amber-50/70 px-3.5 py-2.5">
            <div className="text-xs font-medium tracking-wide text-amber-700">
              最经不起追问的一点
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-amber-900">
              {assessment.weakPoint}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
