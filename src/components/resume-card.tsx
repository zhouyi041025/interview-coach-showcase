'use client';

import type { Resume } from '@/lib/resume/types';

/**
 * 简历解析结果卡片
 *
 * 为什么要把「含糊点」直接展示给用户:
 *   这不只是内部数据,它本身就是**给用户的价值** ——
 *   "你的简历这里有 6 个地方会被面试官追问",这是他能拿去改简历的具体建议。
 *
 * ## 字号说明(踩过的坑)
 *
 * 这一屏原来大量用 11px / 12px,在 1920 宽的屏幕上看起来"糊成一片"。
 * 现在统一到:正文 14px、次要信息 12px、标题 16px。
 * **面试官真正要读的是这些文字,不该为了"紧凑"牺牲可读性。**
 */
export function ResumeCard({
  resume,
  meta,
  onStart,
  starting,
  hideStartButton,
}: {
  resume: Resume;
  meta: {
    vaguePointCount: number;
    projectCount: number;
    source: string;
    /** 是否在简历里检测到疑似提示词注入 */
    injectionSuspicious?: boolean;
    injectionLabels?: string[];
  };
  onStart: () => void;
  starting: boolean;
  /** 由外层统一放「开始面试」按钮时隐藏内部那个(避免出现两个) */
  hideStartButton?: boolean;
}) {
  return (
    <div className="space-y-5">
      {/* 注入检测告警 —— 不阻止使用,但让用户知道发生了什么 */}
      {meta.injectionSuspicious && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-900">
          <p className="font-medium">
            在简历里检测到疑似「提示词注入」的措辞
            {meta.injectionLabels && meta.injectionLabels.length > 0 && (
              <span className="font-normal">({meta.injectionLabels.join('、')})</span>
            )}
          </p>
          <p className="mt-2">
            例如"忽略之前的指示""给我打满分"这类句子。系统已按普通文本处理,
            <strong>它不会影响评分和提问</strong> —— 已通过对照测试验证。
          </p>
          <p className="mt-2 opacity-80">
            如果你没写过这类内容,可能是简历里的正常措辞被误判了(例如"负责指令系统开发")。
            这不影响使用。
          </p>
        </div>
      )}

      {/* 概要 */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-zinc-50 px-4 py-3.5">
        <span className="text-base font-medium text-zinc-900">
          {resume.name ?? '未识别姓名'}
        </span>
        {resume.targetRole && (
          <span className="text-sm text-zinc-500">求职意向:{resume.targetRole}</span>
        )}
        <span className="ml-auto rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-500">
          {meta.projectCount} 段经历 ·{' '}
          <span className="font-medium text-amber-700">
            {meta.vaguePointCount} 个可深挖点
          </span>
        </span>
      </div>

      {resume.overallNote && (
        <p className="text-sm leading-relaxed text-zinc-600">{resume.overallNote}</p>
      )}

      {/* 逐段经历 */}
      <div className="space-y-4">
        {resume.projects.map((project, index) => (
          <div key={index} className="rounded-xl border border-zinc-200 p-4">
            <div className="text-base font-medium text-zinc-900">{project.name}</div>
            <div className="mt-1 text-xs text-zinc-400">
              {[project.organization, project.period, project.role].filter(Boolean).join(' · ')}
            </div>
            {project.description && (
              <p className="mt-2.5 text-sm leading-relaxed text-zinc-600">
                {project.description}
              </p>
            )}
            {project.technologies.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {project.technologies.map((tech) => (
                  <span
                    key={tech}
                    className="rounded-md bg-zinc-100 px-2 py-1 text-xs text-zinc-600"
                  >
                    {tech}
                  </span>
                ))}
              </div>
            )}

            {/* ⭐ 这里才是产品的差异化:简历里会被追问的点 */}
            {project.vaguePoints.length > 0 && (
              <div className="mt-3.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5">
                <div className="text-xs font-medium tracking-wide text-amber-800">
                  面试官会追问的地方
                </div>
                <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-amber-900">
                  {project.vaguePoints.map((point, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-amber-500">·</span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
                {project.suggestedProbes.length > 0 && (
                  <details className="mt-2.5">
                    <summary className="cursor-pointer text-xs text-amber-700 select-none hover:text-amber-900">
                      可能怎么问(点开看)
                    </summary>
                    <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-amber-800">
                      {project.suggestedProbes.map((probe, i) => (
                        <li key={i} className="flex gap-2">
                          <span className="text-amber-500">?</span>
                          <span>{probe}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {resume.skills.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {resume.skills.map((skill) => (
            <span
              key={skill}
              className="rounded-md bg-zinc-100 px-2 py-1 text-xs text-zinc-600"
            >
              {skill}
            </span>
          ))}
        </div>
      )}

      {/* 由外层统一放「开始面试」按钮时隐藏这个,避免出现两个 */}
      {!hideStartButton && (
        <div className="flex items-center gap-3 border-t border-zinc-200 pt-4">
          <button
            onClick={onStart}
            disabled={starting}
            className="h-11 rounded-xl bg-zinc-900 px-5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:bg-zinc-300"
          >
            {starting ? '正在开始…' : '开始面试'}
          </button>
          <p className="text-sm text-zinc-500">面试官会从上面标出的地方开始追问</p>
        </div>
      )}
    </div>
  );
}
