'use client';

import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Icon } from '@/components/brand';
import type { Resume } from '@/lib/resume/types';

export type ParsedResume = {
  resume: Resume;
  meta: {
    vaguePointCount: number;
    projectCount: number;
    source: string;
    injectionSuspicious?: boolean;
    injectionLabels?: string[];
  };
  promptBlock: string;
};

type ParseResponse = Partial<ParsedResume> & { error?: string; hint?: string };

export type ResumeDraftHandle = {
  prepareDraft: () => Promise<'empty' | 'ready' | 'invalid'>;
};

export function ResumeUpload({ ref, onParsed, onBusyChange }: {
  ref: Ref<ResumeDraftHandle>;
  onParsed: (data: ParsedResume) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; hint?: string } | null>(null);
  const [pasted, setPasted] = useState('');
  const pendingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  async function parseFile(file: File): Promise<boolean> {
    if (pendingRef.current) return false;
    pendingRef.current = true;
    setBusy(true);
    onBusyChange(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const response = await fetch('/api/resume', { method: 'POST', body: formData });
      const data = (await response.json().catch(() => ({}))) as ParseResponse;
      if (!response.ok || !data.resume || !data.meta || !data.promptBlock) {
        setError({ message: data.error ?? `解析失败（HTTP ${response.status}）`, hint: data.hint });
        return false;
      }
      onParsed({ resume: data.resume, meta: data.meta, promptBlock: data.promptBlock });
      return true;
    } catch (cause) {
      setError({ message: cause instanceof Error ? cause.message : '网络错误' });
      return false;
    } finally {
      pendingRef.current = false;
      setBusy(false);
      onBusyChange(false);
    }
  }

  useImperativeHandle(ref, () => ({
    async prepareDraft() {
      if (pendingRef.current) return 'invalid';
      const text = pasted.trim();
      if (!text) return 'empty';
      if (text.length < 30) {
        setError({ message: '简历文本太短了', hint: '请至少输入 30 个字符，或留空开始通用练习。' });
        areaRef.current?.focus();
        return 'invalid';
      }
      const ok = await parseFile(new File([text], 'resume.txt', { type: 'text/plain' }));
      return ok ? 'ready' : 'invalid';
    },
  }));

  return (
    <div
      className="landing-resume"
      data-dragging={dragging}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        if (!busy) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        setDragging(false);
        void parseFile(event.dataTransfer.files[0]);
      }}
    >
      <textarea
        ref={areaRef}
        className="landing-textarea"
        placeholder="粘贴简历或项目经历，从这里开始…"
        aria-label="简历文本"
        aria-describedby="resume-format"
        aria-invalid={error ? true : undefined}
        value={pasted}
        disabled={busy}
        onChange={(event) => { setPasted(event.target.value); if (error) setError(null); }}
      />
      <div className="landing-attach-row">
        <button type="button" className="landing-attach" disabled={busy} onClick={() => inputRef.current?.click()}>
          <Icon name="upload" size={16} />上传简历
        </button>
        <span className="landing-format" id="resume-format">PDF / TXT / MD · 5 MB 以内</span>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
        aria-label="上传简历文件"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void parseFile(file);
        }}
      />
      {busy && <p className="sr-only" role="status">正在解析简历</p>}
      {error && <p className="landing-error" role="alert"><strong>{error.message}</strong>{error.hint && ` — ${error.hint}`}</p>}
    </div>
  );
}
