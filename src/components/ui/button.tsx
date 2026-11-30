'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';

/**
 * 统一的按钮
 *
 * 为什么要单独抽出来:原来每个按钮都手写一串 Tailwind 类,
 * 结果同一个"次要操作"在不同地方长得不一样(有的有边框有的没有、
 * 有的圆角 4px 有的 6px)。集中定义能保证一致性,改一次全局生效。
 *
 * 四个变体对应四种语义:
 *   primary   主要动作(发送、开始面试)—— 深色实心
 *   secondary 次要动作(生成报告)—— 浅色带边框
 *   ghost     三级动作(历史、重新开始)—— 纯文字
 *   danger    破坏性动作(停止录音)—— 红色
 */

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-zinc-900 text-white hover:bg-zinc-800 active:bg-zinc-950 shadow-sm disabled:bg-zinc-200 disabled:text-zinc-600',
  secondary:
    'bg-white text-zinc-700 border border-zinc-300 hover:border-zinc-400 hover:bg-zinc-50 active:bg-zinc-100 disabled:opacity-50',
  ghost: 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 disabled:opacity-50',
  danger: 'bg-red-600 text-white hover:bg-red-700 active:bg-red-800 disabled:opacity-50',
};

const SIZES: Record<Size, string> = {
  sm: 'h-8 px-2.5 text-xs rounded-lg',
  md: 'h-10 px-4 text-sm rounded-xl',
  lg: 'h-12 px-5 text-[15px] rounded-xl',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      className={
        'inline-flex items-center justify-center gap-1.5 font-medium transition-colors ' +
        'outline-none focus-visible:ring-2 focus-visible:ring-zinc-500/50 ' +
        'disabled:cursor-not-allowed ' +
        VARIANTS[variant] +
        ' ' +
        SIZES[size] +
        ' ' +
        className
      }
      {...rest}
    >
      {children}
    </button>
  );
}
