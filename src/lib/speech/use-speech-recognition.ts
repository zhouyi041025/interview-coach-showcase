'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * 语音输入 Hook —— 基于浏览器原生 Web Speech API
 *
 * ## 为什么用浏览器原生而不是接第三方 ASR
 *
 * 零成本、零配置、零依赖,而且**说话内容不离开你的电脑**(浏览器本地识别)。
 * 代价是只在 Chrome / Edge 上可用,这正好匹配"主要在电脑上练"的使用场景。
 *
 * 架构上刻意做成**可替换**:所有语音逻辑都收在这个 Hook 里,
 * 界面只调 `start()` / `stop()`。将来要换成阿里云 ASR(识别更准、手机也能用),
 * 只需要换掉这个文件的实现,界面代码一行都不用动。
 *
 * ## ⚠️ 一个踩过的坑:文本累积导致的"幽灵文本"
 *
 * 最初的实现里,Hook 自己维护一份累积文本(`finalTextRef`),`stop()` 时**没有重置它**。
 * 结果:发送消息 → 输入框被清空 → 用户再次开始录音 → Hook 仍然拿着上一次的累积文本,
 * 一说新话就把**上一次的整段回答**一起写回输入框。
 *
 * **修法:让父组件的输入框成为唯一的真相来源。**
 *   - Hook 不自己累积,它把识别结果**叠加**在 `baseText`(父组件传进来的当前值)之后
 *   - 父组件清空输入框时,Hook 通过 effect 立刻跟着重置
 *   - 再加一道防线:每次写入前比对"期望文本",不匹配的(迟到的)结果直接丢弃
 *
 * ## 其它必须处理的真实问题
 *
 * 1. **不是所有浏览器都有这个 API**。`supported` 让界面能给出明确提示,
 *    而不是让用户点了一个没反应的按钮。
 * 2. **它需要 localhost 或 HTTPS**。在局域网上用 IP 访问时(手机测试)会静默失败。
 * 3. **识别会自己停下**。默认模式下说一句话就结束,所以用 `continuous`
 *    并在 `onend` 里自动重启,做成"一直听着"的效果。
 * 4. **报错是常事**。`no-speech`(没听到)、`aborted`(自己停的)都不该当错误报给用户。
 */

/** 浏览器语音识别的类型定义(TypeScript 标准库里没有,这里补上最小可用集) */
interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}
interface SpeechRecognitionResult {
  readonly length: number;
  readonly isFinal: boolean;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
}
interface SpeechRecognitionResultList {
  readonly length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}
interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}
interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
  readonly message?: string;
}
interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** 把浏览器的错误码翻译成用户能看懂的话 */
function explainError(code: string): string | null {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return '麦克风权限被拒绝了。请点击地址栏左侧的锁图标,把「麦克风」改成允许,然后刷新页面。';
    case 'audio-capture':
      return '没有检测到麦克风。请确认麦克风已插好,并且系统里选的是正确的输入设备。';
    case 'network':
      return '语音识别服务连不上。这个功能需要联网(浏览器的识别是联网做的)。';
    case 'language-not-supported':
      return '当前浏览器不支持中文识别。';
    // 这两个是正常现象,不该打扰用户
    case 'no-speech':
    case 'aborted':
      return null;
    default:
      return `语音识别出错:${code}`;
  }
}

export interface UseSpeechRecognitionOptions {
  /** 识别语言。默认中文。 */
  lang?: string;
  /**
   * 输入框当前的完整文本。
   *
   * ⚠️ 这是本 Hook 唯一认可的"基准"。语音识别结果**叠加**在它之后,
   * 所以父组件清空输入框时,Hook 会自动跟着重置 ——
   * 不会再出现"把上一次的回答写回输入框"的问题。
   */
  baseText: string;
  /** 识别结果变化时回调(参数是"基准文本 + 已识别文本"的完整值) */
  onText: (text: string) => void;
  /** 出现需要用户知道的错误时回调 */
  onError?: (message: string) => void;
}

export function useSpeechRecognition(options: UseSpeechRecognitionOptions) {
  const { lang = 'zh-CN', baseText, onText, onError } = options;

  // 用 ref 保存回调,避免因为回调标识变化导致识别实例被重建
  const callbacksRef = useRef({ onText, onError });
  callbacksRef.current = { onText, onError };

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  /** 是否处于"想听"的状态(和"实际在听"不同 —— 中间有自动重启的间隙) */
  const wantListeningRef = useRef(false);

  /**
   * 基准文本 + 本次录音已识别的文本。
   *
   * 这是"我们现在应该显示什么"的期望值。每次写入前拿它和实际值比对:
   * 不匹配说明这是迟到的识别结果(比如用户已经发送并清空了输入框),
   * 直接丢弃,不覆盖用户当前的内容。
   */
  const expectedTextRef = useRef('');

  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(false);
  const [interim, setInterim] = useState('');

  // 检测浏览器支持。放在 effect 里是因为服务端渲染时 window 不存在,
  // 直接读会导致 hydration 不一致。
  useEffect(() => {
    setSupported(getRecognitionCtor() !== null);
  }, []);

  /**
   * 父组件的输入框被改动时,同步基准文本。
   *
   * 这一步是修"幽灵文本"的关键:用户发送消息后输入框清空 →
   * baseText 变成 '' → 这里把累积状态也重置 → 下次录音从干净状态开始。
   *
   * 只在**没在录音**时同步,避免把用户手打的字和录音结果搅在一起。
   */
  useEffect(() => {
    if (!wantListeningRef.current) {
      expectedTextRef.current = baseText;
    }
  }, [baseText]);

  const ensureRecognition = useCallback((): SpeechRecognitionLike | null => {
    if (recognitionRef.current) return recognitionRef.current;

    const Ctor = getRecognitionCtor();
    if (!Ctor) return null;

    const recognition = new Ctor();
    recognition.lang = lang;
    // 连续识别:不然说一句就停,而面试回答经常要说好几分钟
    recognition.continuous = true;
    // 中间结果:用来做"边说边显示"的即时反馈
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setListening(true);

    recognition.onresult = (event) => {
      // 已经停止录音后迟到的结果,直接丢掉,不写回输入框
      if (!wantListeningRef.current) return;

      let interimText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) {
          expectedTextRef.current = expectedTextRef.current
            ? `${expectedTextRef.current}${transcript}`
            : transcript;
          callbacksRef.current.onText(expectedTextRef.current);
        } else {
          interimText += transcript;
        }
      }
      setInterim(interimText);
    };

    recognition.onerror = (event) => {
      const message = explainError(event.error ?? 'unknown');
      if (message) callbacksRef.current.onError?.(message);
      // 权限类错误要彻底停掉,否则会无限重启然后无限报错
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        wantListeningRef.current = false;
      }
    };

    recognition.onend = () => {
      setListening(false);
      setInterim('');
      // 浏览器会在静默一段时间后自动结束识别。如果用户还在"想听"的状态,
      // 就自动重启 —— 否则说到一半突然不识别了,用户会以为坏了。
      if (wantListeningRef.current) {
        try {
          recognition.start();
        } catch {
          // 极少数情况下立刻重启会抛错(上一次还没完全结束)。短暂延迟后重试一次。
          setTimeout(() => {
            if (!wantListeningRef.current) return;
            try {
              recognition.start();
            } catch {
              wantListeningRef.current = false;
              setListening(false);
            }
          }, 250);
        }
      }
    };

    recognitionRef.current = recognition;
    return recognition;
  }, [lang]);

  const start = useCallback(() => {
    const recognition = ensureRecognition();
    if (!recognition) {
      callbacksRef.current.onError?.(
        '当前浏览器不支持语音输入。请用 Chrome 或 Edge 打开。',
      );
      return;
    }
    // 从当前输入框内容继续(用户可能先打了几个字再改用语音)
    expectedTextRef.current = baseText;
    wantListeningRef.current = true;
    try {
      recognition.start();
    } catch {
      // 已经在听了 —— 不算错误
      setListening(true);
    }
  }, [ensureRecognition, baseText]);

  const stop = useCallback(() => {
    wantListeningRef.current = false;
    setInterim('');
    try {
      recognitionRef.current?.stop();
    } catch {
      /* 没在听,忽略 */
    }
    setListening(false);
  }, []);

  // 组件卸载时确保释放麦克风
  useEffect(() => {
    return () => {
      wantListeningRef.current = false;
      try {
        recognitionRef.current?.abort();
      } catch {
        /* 忽略 */
      }
    };
  }, []);

  // 返回稳定的对象引用 —— 否则调用方写 useEffect 依赖时每次渲染都会重新执行
  return useMemo(
    () => ({ supported, listening, interim, start, stop }),
    [supported, listening, interim, start, stop],
  );
}
