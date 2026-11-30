import type { Metadata } from "next";
import "./globals.css";

/**
 * 系统字体栈(含中文)。
 *
 * 原来用 Geist,但它只有 latin 子集 —— 中文会回退到 Arial/宋体,
 * 中英混排(比如"用 BM25 加向量精排")时字重和字距明显不统一。
 *
 * 直接用系统字体栈,让每个平台都用自己最好的中文字体:
 *   Windows → 微软雅黑 / Mac → PingFang SC / Linux → Noto Sans CJK
 * 英文部分走 Segoe UI / SF Pro,和中文能自然搭配。
 */
const APP_FONT_STACK = [
  '-apple-system',
  'BlinkMacSystemFont',
  '"Segoe UI"',
  '"PingFang SC"',
  '"Hiragino Sans GB"',
  '"Microsoft YaHei UI"',
  '"Microsoft YaHei"',
  '"Source Han Sans SC"',
  '"Noto Sans CJK SC"',
  'sans-serif',
].join(', ');

export const metadata: Metadata = {
  title: "Interview Coach · AI 模拟面试",
  description: "从你的简历出发，练习 AI 应用开发岗位面试。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full" style={{ '--font-app-sans': APP_FONT_STACK } as React.CSSProperties}>
      <body className="h-full">{children}</body>
    </html>
  );
}
