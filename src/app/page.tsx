'use client'; // 必须写在第一行:表示这个文件在浏览器里运行

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { useEffect, useRef, useState } from 'react';
import {
  MODES,
  MODE_LABELS,
  TARGET_QUESTION_COUNT,
  initialState,
  type InterviewState,
  type Mode,
} from '@/lib/interview/types';
import { progressPercent } from '@/lib/interview/statemachine';
import type { Resume } from '@/lib/resume/types';
import type { InterviewReport, InterviewRecord } from '@/lib/report/types';
import {
  clearHistory,
  compareLastTwo,
  loadHistory,
  makeRecordId,
  saveRecord,
  toTrendPoints,
  type Comparison,
  type TrendPoint,
} from '@/lib/report/history';
import { AssessmentCard, type AssessmentPart } from '@/components/assessment-card';
import { ResumeCard } from '@/components/resume-card';
import { ResumeUpload } from '@/components/resume-upload';
import { ReportView } from '@/components/report-view';
import { DIMENSION_NAMES, HistoryView } from '@/components/history-view';
import { VoiceInput } from '@/components/voice-input';
import { SetupScreen } from '@/components/setup-screen';
import { Brand, Icon } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { parseStreamedText } from '@/lib/interview/parse-stream';

/**
 * 有简历时的开场指令。
 *
 * 注意这里**不让候选人做自我介绍** —— 面试官手上已经有简历了,
 * 让人从头背一遍是浪费整场面试最宝贵的时间。直接点出简历里的具体项目开始深挖。
 */
const KICKOFF_WITH_RESUME = '我已经上传了简历,请开始面试。';
/** 没有简历时的开场指令 */
const KICKOFF_NO_RESUME = '我准备好了,请开始面试。';

interface ResumeData {
  resume: Resume;
  meta: {
    vaguePointCount: number;
    projectCount: number;
    source: string;
    injectionSuspicious?: boolean;
    injectionLabels?: string[];
  };
  promptBlock: string;
}

/** 界面阶段 */
type Stage = 'setup' | 'interview' | 'report';

export default function Page() {
  const [stage, setStage] = useState<Stage>('setup');
  const [resumeData, setResumeData] = useState<ResumeData | null>(null);
  const [mode, setMode] = useState<Mode>('coach');
  const [input, setInput] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // 报告
  const [report, setReport] = useState<InterviewReport | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [generatingReport, setGeneratingReport] = useState(false);

  // 历史
  const [history, setHistory] = useState<InterviewRecord[]>([]);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [comparison, setComparison] = useState<Comparison | null>(null);

  // 发送时读一次的值,用 ref 保存(避免变化时重建 transport 导致对话状态错乱)
  const resumeBlockRef = useRef<string | null>(null);
  const stateRef = useRef<InterviewState>(initialState);

  /**
   * ⚠️ mode 必须走 ref,不能直接闭包引用。
   *
   * transport 只在首次渲染时创建一次(用 useRef 保证引用稳定),
   * 所以它会永久捕获创建那一刻的 `mode` —— 而那时用户还没选模式(值是 null)。
   * 结果就是无论用户选了什么,请求里带的都是 null,模式选择完全失效。
   *
   * 用一个 ref 存最新值,transport 的回调每次读 ref.current 即可。
   */
  const modeRef = useRef<Mode | null>(null);
  modeRef.current = mode;

  const [interviewState, setInterviewState] = useState<InterviewState>(initialState);

  // 自动滚到底部 —— 新消息出现时用户不该还要手动滚
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setHistory(loadHistory());
  }, []);

  const transport = useRef(
    new DefaultChatTransport({
      api: '/api/interview',
      body: () => ({
        mode: modeRef.current,
        resumeBlock: resumeBlockRef.current,
        state: stateRef.current,
      }),
    }),
  ).current;

  const { messages, sendMessage, status, error } = useChat({
    transport,
    onData(part) {
      if (part.type !== 'data-state') return;
      // Apply each state event once, not repeatedly from streamed message snapshots.
      const next = part.data as InterviewState;
      stateRef.current = next;
      setInterviewState(next);
    },
  });

  const isBusy = status === 'streaming' || status === 'submitted';

  // 新消息或正在生成时,滚到底部
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, isBusy]);

  function handleResumeParsed(data: ResumeData) {
    setResumeData(data);
    resumeBlockRef.current = data.promptBlock;
  }

  function handleStart(selected: Mode, withResume: boolean) {
    modeRef.current = selected;
    setMode(selected);
    if (!withResume) {
      setResumeData(null);
      resumeBlockRef.current = null;
    }
    setInterviewState(initialState);
    stateRef.current = initialState;
    setStage('interview');
    sendMessage({ text: withResume ? KICKOFF_WITH_RESUME : KICKOFF_NO_RESUME });
  }

  function handleSend() {
    if (input.trim() === '' || isBusy) return;
    sendMessage({ text: input });
    setInput('');
  }

  /** 结束面试并生成报告 */
  async function handleFinish() {
    if (!mode || generatingReport) return;
    setGeneratingReport(true);
    setReportError(null);

    try {
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          messages,
          mode,
          state: stateRef.current,
          resumeBlock: resumeBlockRef.current,
        }),
      });
      const data = (await res.json().catch(() => null)) as { report?: InterviewReport; error?: string } | null;

      if (!res.ok || !data?.report) {
        setReportError(data?.error ?? `生成失败(HTTP ${res.status})`);
        return;
      }

      setReport(data.report);
      setStage('report');

      const record: InterviewRecord = {
        id: makeRecordId(),
        completedAt: new Date().toISOString(),
        mode,
        usedResume: Boolean(resumeBlockRef.current),
        candidateName: resumeData?.resume.name ?? null,
        finalPhase: stateRef.current.phase,
        questionCount: stateRef.current.questionCount,
        assessments: stateRef.current.assessments.map((a) => ({
          score: a.score,
          weakPoint: a.weakPoint,
          comment: a.comment,
        })),
        topics: stateRef.current.currentTopic ? [stateRef.current.currentTopic] : [],
        usage: stateRef.current.usage ?? [],
        report: data.report,
      };
      saveRecord(record);
      const nextHistory = loadHistory();
      setHistory(nextHistory);
      setTrend(toTrendPoints(nextHistory));
      setComparison(compareLastTwo(nextHistory, DIMENSION_NAMES));
    } catch (err) {
      setReportError(err instanceof Error ? err.message : '网络错误');
    } finally {
      setGeneratingReport(false);
    }
  }

  function handleRestart() {
    window.location.reload();
  }

  function handleShowHistory() {
    const items = loadHistory();
    setHistory(items);
    setTrend(toTrendPoints(items));
    setComparison(compareLastTwo(items, DIMENSION_NAMES));
    setShowHistory(true);
  }

  const percent = progressPercent(interviewState);
  const avgScore =
    interviewState.assessments.length > 0
      ? interviewState.assessments.reduce((s, a) => s + a.score, 0) /
        interviewState.assessments.length
      : null;

  // 最近一轮评估 —— 桌面端放在右侧栏,不用滚动就能看到
  const latestAssessment = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const found = readAssessment(messages[i]);
      if (found) return found;
    }
    return null;
  })();

  /* ================================================================
   * 阶段一 / 二:准备页(上传简历 → 选模式)
   * ================================================================ */
  if (stage === 'setup') {
    return (
      <div className="practice-shell scroll-slim" data-view={showHistory ? 'history' : 'landing'}>
        <header className="site-header">
          <div className="site-header-inner">
            <Brand />
            <nav aria-label="工作台" className="site-nav">
              <button type="button" className="nav-button" aria-current={!showHistory ? 'page' : undefined} onClick={() => setShowHistory(false)}>练习工作台</button>
              <button type="button" className="nav-button" aria-current={showHistory ? 'page' : undefined} onClick={handleShowHistory}>
                <Icon name="history" size={17} /><span>练习记录</span>{history.length > 0 && <span className="nav-count">{history.length}</span>}
              </button>
            </nav>
          </div>
        </header>
        {showHistory ? (
          <main className="history-shell">
            <div className="mb-5">
              <h1 className="text-2xl font-bold tracking-tight">练习记录</h1>
              <p className="mt-1 text-sm text-zinc-600">回顾历次面试与表现变化。</p>
            </div>
            <HistoryView
              history={history}
              trend={trend}
              comparison={comparison}
              onClear={() => {
                clearHistory();
                setHistory([]);
                setTrend([]);
                setComparison(null);
              }}
            />
          </main>
        ) : (
          <SetupScreen
            resumeData={resumeData}
            mode={mode}
            onModeChange={setMode}
            onResumeParsed={handleResumeParsed}
            onClearResume={() => {
              setResumeData(null);
              resumeBlockRef.current = null;
            }}
            onStart={handleStart}
          />
        )}
      </div>
    );
  }

  /* ================================================================
   * 阶段三:面试进行中
   *
   * 布局是这个页面最关键的部分:
   *   头部固定 → 中间独立滚动 → 输入框固定在底部
   * 这样无论对话多长,输入框永远在同一个位置,不需要滚下去找。
   * ================================================================ */
  if (stage === 'interview') {
    return (
      <div className="flex h-dvh flex-col">
        <TopBar
          title="AI 应用开发工程师面试"
          subtitle={mode ? MODE_LABELS[mode] : ''}
          right={
            <Button variant="ghost" size="sm" onClick={handleRestart}>
              重新开始
            </Button>
          }
          progress={
            <div className="mt-2">
              <div className="mb-1 flex items-baseline justify-between text-xs text-zinc-600">
                <span>
                  第 {Math.min(Math.max(interviewState.questionCount, 1), TARGET_QUESTION_COUNT)} /{' '}
                  {TARGET_QUESTION_COUNT} 题
                  {interviewState.currentTopic && (
                    <span className="ml-2 text-zinc-400">
                      正在聊:{interviewState.currentTopic}
                    </span>
                  )}
                </span>
                {avgScore !== null && mode === 'coach' && (
                  <span className="text-zinc-600">
                    均分 <span className="font-medium">{avgScore.toFixed(1)}</span>
                  </span>
                )}
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-zinc-200">
                <div
                  className="h-full rounded-full bg-zinc-800 transition-all duration-500"
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>
          }
        />

        {/* 内容区:桌面端两栏(对话 + 评估侧栏) */}
        <div className="flex flex-1 overflow-hidden">
          <div ref={scrollRef} className="scroll-slim flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-2xl space-y-5 px-5 py-6">
              {messages.map((m) => {
                if (m.role === 'user') {
                  const text = textOf(m);
                  if (text === KICKOFF_WITH_RESUME || text === KICKOFF_NO_RESUME) return null;
                  return <UserBubble key={m.id} text={text} />;
                }
                const { question } = parseStreamedText(textOf(m));
                const assessment = readAssessment(m);
                return (
                  <div key={m.id} className="space-y-2.5">
                    {question && <InterviewerBubble text={question} streaming={isBusy && m === messages[messages.length - 1]} />}
                    {/* 窄屏下评估卡片内联显示;宽屏由右侧栏承担,这里隐藏避免重复 */}
                    {assessment && (
                      <div className="xl:hidden">
                        <AssessmentCard part={assessment} mode={mode} />
                      </div>
                    )}
                  </div>
                );
              })}

              {isBusy && messages[messages.length - 1]?.role === 'user' && (
                <div className="flex items-center gap-2 text-sm text-zinc-400">
                  <span className="flex gap-1">
                    <Dot delay="0ms" />
                    <Dot delay="150ms" />
                    <Dot delay="300ms" />
                  </span>
                  面试官正在想下一个问题…
                </div>
              )}

              {error && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  出错了:{error.message}
                </div>
              )}

              {reportError && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  暂未生成复盘报告：{reportError}。你的对话仍保留，可在下方重试。
                </div>
              )}

              {/* 结束面试的入口 —— 放在对话末尾,答完最后一题自然看到 */}
              {interviewState.assessments.length > 0 && (
                <div className="flex flex-col items-center gap-1 border-t border-zinc-200 pt-6 text-center">
                  <Button
                    variant="secondary"
                    onClick={() => void handleFinish()}
                    disabled={generatingReport || isBusy}
                  >
                    {generatingReport ? '正在生成报告(需要 20~40 秒)…' : '结束面试,生成复盘报告'}
                  </Button>
                  <p className="text-xs text-zinc-400">报告会分析你的表现并给出可执行的改进建议</p>
                </div>
              )}
            </div>
          </div>

          {/* 桌面端右侧:本轮评估,不用滚动就能看到 */}
          {latestAssessment && (
            <aside className="scroll-slim hidden w-80 shrink-0 overflow-y-auto border-l border-zinc-200 bg-white px-4 py-5 xl:block">
              <h2 className="mb-3 text-xs font-medium tracking-wide text-zinc-400 uppercase">
                本轮评估
              </h2>
              <AssessmentCard part={latestAssessment} mode={mode} />
              {mode === 'strict' && (
                <p className="mt-3 text-xs leading-relaxed text-zinc-400">
                  严格模式下面试中不显示分数 —— 全部反馈会在结束后的报告里统一给出。
                </p>
              )}
            </aside>
          )}
        </div>

        {/* 输入区:固定底部,永远在同一个位置 */}
        <div className="session-composer border-t border-zinc-200 bg-white/95 backdrop-blur">
          <div className="mx-auto w-full max-w-2xl space-y-2 px-5 py-3">
            <VoiceInput
              value={input}
              disabled={isBusy}
              onError={setVoiceError}
              onText={setInput}
            />

            {voiceError && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
                <span className="flex-1">{voiceError}</span>
                <button className="shrink-0 underline" onClick={() => setVoiceError(null)}>
                  知道了
                </button>
              </div>
            )}

            <div className="flex items-end gap-2">
              <textarea
                className="scroll-slim max-h-48 min-h-[52px] flex-1 resize-none rounded-xl border border-zinc-300 bg-white px-3.5 py-3 text-[15px] leading-relaxed outline-none transition focus:border-zinc-500 focus:ring-2 focus:ring-zinc-900/5 disabled:bg-zinc-50"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                rows={2}
                placeholder="输入你的回答，或使用语音…"
                aria-label="面试回答"
                disabled={isBusy}
              />
              <Button
                onClick={handleSend}
                disabled={isBusy || input.trim() === ''}
                className="h-[52px] px-5"
              >
                {isBusy ? '生成中' : '发送'}
              </Button>
            </div>
            <p className="text-xs text-zinc-500">
              Enter 发送 · Shift+Enter 换行
              {mode === 'coach' ? ' · 陪练模式会逐轮给出点评' : ' · 严格模式全程不给反馈'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  /* ================================================================
   * 阶段四:复盘报告
   * ================================================================ */
  return (
    <div className="flex h-dvh flex-col">
      <TopBar
        title="复盘报告"
        subtitle="这场面试的分析与建议"
        right={
          <Button variant="ghost" size="sm" onClick={handleRestart}>
            再练一场
          </Button>
        }
      />
      <div className="scroll-slim flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-6 py-8">
          {report && (
            <ReportView report={report} usage={stateRef.current.usage} onRestart={handleRestart} />
          )}
        </div>
      </div>
    </div>
  );
}

/* ================================================================
 * 布局零件
 * ================================================================ */

function TopBar({
  title,
  subtitle,
  right,
  progress,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  progress?: React.ReactNode;
}) {
  return (
    <header className="session-header shrink-0 border-b border-zinc-200 bg-white">
      <div className="mx-auto w-full max-w-5xl px-5 py-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="session-mark"><Icon name="spark" size={20} /></span>
            <div className="min-w-0">
              <h1 className="truncate text-[15px] font-semibold text-zinc-950">{title}</h1>
              {subtitle && <p className="truncate text-xs text-zinc-600">{subtitle}</p>}
            </div>
          </div>
          {right && <div className="shrink-0">{right}</div>}
        </div>
        {progress}
      </div>
    </header>
  );
}

/** 面试官的问题 —— 界面主角,所以字号最大、留白最多 */
function InterviewerBubble({ text, streaming }: { text: string; streaming?: boolean }) {
  return (
    <div className="flex gap-3">
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-zinc-800 text-[11px] font-medium text-white">
        面
      </div>
      <div
        className={
          'flex-1 rounded-2xl rounded-tl-sm border border-zinc-200 bg-white px-4 py-3.5 shadow-sm ' +
          (streaming ? 'streaming-cursor' : '')
        }
      >
        <p className="text-[15px] leading-[1.75] whitespace-pre-wrap text-zinc-800">{text}</p>
      </div>
    </div>
  );
}

/** 候选人的回答 */
function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end gap-3">
      <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-zinc-900 px-4 py-3">
        <p className="text-sm leading-relaxed whitespace-pre-wrap text-white">{text}</p>
      </div>
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-[11px] font-medium text-zinc-600">
        我
      </div>
    </div>
  );
}

/** 等待时的跳动圆点 */
function Dot({ delay }: { delay: string }) {
  return (
    <span
      className="inline-block h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-300"
      style={{ animationDelay: delay }}
    />
  );
}

/* ================================================================
 * 工具
 * ================================================================ */

/** 从一个 UIMessage 里取出纯文本(新版结构是 parts 数组,不是 content 字符串) */
function textOf(message: { parts: Array<{ type: string; text?: string }> }) {
  return message.parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text ?? '')
    .join('');
}

/** 从一条消息里读取评估数据部件 */
function readAssessment(message: { parts: Array<{ type: string }> }): AssessmentPart | null {
  // Streaming may emit both a loading event and a later result for the same turn.
  for (let i = message.parts.length - 1; i >= 0; i--) {
    const part = message.parts[i];
    if (part.type === 'data-assessment') {
      return (part as unknown as { data: AssessmentPart }).data;
    }
  }
  return null;
}
