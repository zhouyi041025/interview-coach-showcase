import type { ReactNode } from 'react';

const paths = {
  spark: <><path d="M12 2.5 14.45 9.55 21.5 12l-7.05 2.45L12 21.5l-2.45-7.05L2.5 12l7.05-2.45L12 2.5Z"/><path d="M19 3v4m-2-2h4"/></>,
  arrow: <path d="M4.5 12h14m-5.5-5.5 5.5 5.5-5.5 5.5"/>,
  history: <><path d="M3.5 12a8.5 8.5 0 1 1 1.7 5.1M3.5 12V6.5m0 5.5h5.5"/><path d="M12 7.5V12l3 2"/></>,
  upload: <><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M4 14v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5"/></>,
  target: <><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8"/></>,
  coach: <><path d="M20.5 11a7.5 7.5 0 0 1-7.5 7.5H9l-4.5 2V17A7.5 7.5 0 0 1 9 3.5h4a7.5 7.5 0 0 1 7.5 7.5Z"/><path d="M8 11h9m-9 3h5"/></>,
  check: <path d="m5 12 4 4 10-10"/>,
  lock: <><rect x="6" y="10" width="12" height="10" rx="2"/><path d="M8.5 10V7a3.5 3.5 0 0 1 7 0v3m-3.5 4v2"/></>,
} satisfies Record<string, ReactNode>;

export function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark"><Icon name="spark" size={22} /></span>
      <span>Interview<span className="brand-second"> Coach</span></span>
    </div>
  );
}
