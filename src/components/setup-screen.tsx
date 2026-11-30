'use client';

import { useEffect, useRef, useState } from 'react';
import { MODES, type Mode } from '@/lib/interview/types';
import { Icon } from '@/components/brand';
import { ResumeCard } from '@/components/resume-card';
import { ResumeUpload, type ParsedResume, type ResumeDraftHandle } from '@/components/resume-upload';

const modes = {
  strict: { title: '正式模拟', detail: '结束后统一反馈', icon: 'target' },
  coach: { title: '逐轮陪练', detail: '每轮点评，即时改进', icon: 'coach' },
} as const;

export function SetupScreen({
  resumeData, mode, onModeChange, onResumeParsed, onClearResume, onStart,
}: {
  resumeData: ParsedResume | null;
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  onResumeParsed: (data: ParsedResume) => void;
  onClearResume: () => void;
  onStart: (mode: Mode, withResume: boolean) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const uploadRef = useRef<ResumeDraftHandle>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  async function startInterview() {
    if (uploading) return;
    const result = resumeData ? 'ready' : await uploadRef.current?.prepareDraft();
    if (!mountedRef.current || result === 'invalid') return;
    onStart(mode, result === 'ready');
  }

  return (
    <main className="landing-main">
      <div className="landing-intro">
        <p className="landing-eyebrow"><Icon name="spark" size={15} /> AI 应用开发 · 模拟面试</p>
        <h1>把项目<span>讲到细节。</span></h1>
        <p className="landing-copy">从你的简历出发，练习真实面试里会被追问的问题。</p>
      </div>

      <section className="landing-workbench" aria-label="配置并开始模拟面试">
        {resumeData ? (
          <div className="landing-parsed">
            <div className="parsed-head">
              <span><Icon name="check" size={17} />简历已解析</span>
              <button type="button" className="text-action" onClick={onClearResume}>更换简历</button>
            </div>
            <ResumeCard resume={resumeData.resume} meta={resumeData.meta} starting={false}
              onStart={() => void startInterview()} hideStartButton />
          </div>
        ) : (
          <ResumeUpload ref={uploadRef} onParsed={onResumeParsed} onBusyChange={setUploading} />
        )}

        <div className="landing-controls">
          <fieldset className="mode-pills" disabled={uploading}>
            <legend className="sr-only">选择练习模式</legend>
            {MODES.map((m) => (
              <label className="mode-pill" key={m} data-selected={mode === m} title={modes[m].detail}>
                <input type="radio" name="interview-mode" value={m} checked={mode === m} onChange={() => onModeChange(m)} aria-describedby="practice-mode-note" />
                <Icon name={modes[m].icon} size={17} />
                <span>{modes[m].title}</span>
              </label>
            ))}
          </fieldset>
          <button type="button" className="landing-start" onClick={() => void startInterview()} disabled={uploading}>
            <span>{uploading ? '正在解析简历' : '开始面试'}</span><Icon name="arrow" size={18} />
          </button>
        </div>
      </section>
      <p className="landing-note" id="practice-mode-note">
        {modes[mode].detail}<span aria-hidden="true">·</span>
        {resumeData ? '本场将按简历内容追问' : '也可以留空，直接练习'}
      </p>
      <footer className="landing-footer"><Icon name="lock" size={14} />面试历史保存在当前浏览器</footer>
    </main>
  );
}
