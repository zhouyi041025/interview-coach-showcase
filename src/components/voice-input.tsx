'use client';

import { useEffect, useState } from 'react';
import { Icon } from '@/components/brand';
import { useSpeechRecognition } from '@/lib/speech/use-speech-recognition';

/**
 * 语音输入条
 *
 * ## 一个重要的产品决策:语音填入输入框,而不是自动发送
 *
 * 自动发送看起来更流畅,但风险太高:语音识别会出错(技术术语尤其容易),
 * 而且真实面试里说错一句话要立刻改口 —— 如果自动发出去了,就收不回来了。
 *
 * 所以做成两步:**说完 → 看一眼 → 按回车发送**。
 * 这既保留了"用嘴答题"的自然感,又不牺牲准确性。
 *
 * ## 为什么要显示中间结果
 *
 * 浏览器识别一句话要等 1~2 秒才给最终结果。如果这段时间界面毫无反应,
 * 用户会以为没在工作,然后重复说一遍。显示中间结果(灰色斜体)让用户
 * 立刻看到"它在听",这是体验上的关键差别。
 *
 * ## ⚠️ 一个踩过的 bug:发送后上一段文字又回到输入框
 *
 * 原因是 Hook 内部自己累积文本,`stop()` 时没重置,于是下次录音会把旧文本一起写回来。
 *
 * 修法是**让输入框成为唯一的真相来源**:
 *   - 这个组件把 `value`(输入框当前值)作为 `baseText` 传给 Hook
 *   - 发送消息后父组件清空输入框 → `value` 变成空 → Hook 立刻重置
 *   - Hook 里还有一道"期望文本比对",迟到的识别结果会被丢弃
 *
 * 另外这个组件会在 `disabled`(发送中/生成中)时**自动停止录音**,
 * 避免发送之后还有识别结果往回写。
 */
export function VoiceInput({
  value,
  onText,
  onError,
  disabled,
}: {
  /** 输入框当前内容。语音结果会叠加在它之后。 */
  value: string;
  /** 识别结果变化时回调,参数是输入框应当变成的完整文本 */
  onText: (text: string) => void;
  onError: (message: string) => void;
  disabled?: boolean;
}) {
  const [elapsed, setElapsed] = useState(0);

  const speech = useSpeechRecognition({
    lang: 'zh-CN',
    baseText: value,
    onText,
    onError,
  });

  // 录音计时器 —— 让用户知道已经说了多久,方便控制回答长度
  useEffect(() => {
    if (!speech.listening) {
      setElapsed(0);
      return;
    }
    const startedAt = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 500);
    return () => clearInterval(timer);
  }, [speech.listening]);

  // 发送中/生成中时自动停止录音 ——
  // 否则发送之后识别结果还会继续写回输入框,下一个问题里混进上一段的尾巴
  useEffect(() => {
    if (disabled && speech.listening) {
      speech.stop();
    }
  }, [disabled, speech]);

  // 浏览器不支持时,明确告诉用户而不是给一个没反应的按钮
  if (!speech.supported) {
    return (
      <p className="text-xs text-zinc-600">当前浏览器不支持语音输入，可继续键入回答。</p>
    );
  }

  const formatElapsed = (seconds: number) =>
    `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            if (speech.listening) {
              speech.stop();
            } else {
              speech.start();
            }
          }}
          disabled={disabled}
          className={
            'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-40 ' +
            (speech.listening
              ? 'bg-red-600 text-white hover:bg-red-700'
              : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-100')
          }
        >
          {/* 录音时显示跳动的圆点,是最直观的"正在听"反馈 */}
          {speech.listening ? (
            <>
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-white" />
              停止录音 · {formatElapsed(elapsed)}
            </>
          ) : (
            <><Icon name="coach" size={15} /> 语音回答</>
          )}
        </button>

        {!speech.listening && (
          <span className="text-xs text-zinc-600">
            识别结果会填入输入框，不会自动发送。
          </span>
        )}
      </div>

      {/* 实时中间结果 */}
      {speech.listening && speech.interim && (
        <div className="rounded-lg border border-dashed border-zinc-300 px-3.5 py-3 text-sm italic text-zinc-500">
          {speech.interim}
          <span className="ml-1 animate-pulse">▌</span>
        </div>
      )}
    </div>
  );
}
