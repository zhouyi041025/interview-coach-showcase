/**
 * 简历文件解析
 *
 * 为什么需要本地解析:
 *   实测发现 DeepSeek **不支持文件输入**(AI SDK 警告 "user message part type: file
 *   is not supported"),把 PDF 直接交给模型会得到一个全空的结构 —— 而且不报错。
 *   所以必须先在本地把文件转成文本,再把文本交给模型。
 *
 * 用什么:unpdf(基于 PDFium 的纯 JS 实现)。选它的理由:
 *   - 纯 JS,不需要系统依赖(这台机器没有 Docker,也不想装原生模块)
 *   - 实测能完整提取文本(关键词全部命中)
 */
import { extractText, getDocumentProxy } from 'unpdf';
import { MAX_RESUME_BYTES, MIN_USEFUL_TEXT_LENGTH, type ResumeSource } from './types';

export interface ParsedFile {
  text: string;
  source: ResumeSource;
  /** 页数,仅 PDF 有 */
  pages?: number;
}

/** 可接受的文件类型 */
const PDF_TYPES = ['application/pdf'];
const TEXT_TYPES = ['text/plain', 'text/markdown', 'text/x-markdown'];

export class ResumeParseError extends Error {
  constructor(
    message: string,
    /** 给用户看的可行动建议 */
    readonly hint: string,
  ) {
    super(message);
    this.name = 'ResumeParseError';
  }
}

/** 从上传的文件里提取纯文本 */
export async function parseResumeFile(file: File): Promise<ParsedFile> {
  if (file.size === 0) {
    throw new ResumeParseError('文件是空的', '请确认文件内容完整后重新上传。');
  }
  if (file.size > MAX_RESUME_BYTES) {
    throw new ResumeParseError(
      `文件太大(${(file.size / 1024 / 1024).toFixed(1)}MB)`,
      `简历一般不超过 1MB。当前上限是 ${MAX_RESUME_BYTES / 1024 / 1024}MB,请压缩或换一个文件。`,
    );
  }

  const isPdf = PDF_TYPES.includes(file.type) || file.name.toLowerCase().endsWith('.pdf');
  const isText =
    TEXT_TYPES.includes(file.type) ||
    /\.(txt|md|markdown)$/i.test(file.name) ||
    file.type.startsWith('text/');

  if (isPdf) return parsePdf(file);

  if (isText) {
    const text = (await file.text()).trim();
    assertUseful(text, file.name);
    return { text, source: 'text' };
  }

  throw new ResumeParseError(
    `不支持的文件类型:${file.type || file.name}`,
    '目前支持 PDF 和纯文本(.txt / .md)。Word 文档请先导出为 PDF,或直接把简历内容粘贴到文本框。',
  );
}

async function parsePdf(file: File): Promise<ParsedFile> {
  const buffer = new Uint8Array(await file.arrayBuffer());

  let text: string;
  let pages: number;
  try {
    const pdf = await getDocumentProxy(buffer);
    const extracted = await extractText(pdf, { mergePages: true });
    text = extracted.text.trim();
    pages = extracted.totalPages;
  } catch (error) {
    throw new ResumeParseError(
      `PDF 解析失败:${error instanceof Error ? error.message : '未知错误'}`,
      '文件可能已损坏或加密。可以试试用浏览器打开它另存一份,或者把简历内容直接粘贴到文本框。',
    );
  }

  assertUseful(text, file.name, pages);
  return { text, source: 'pdf', pages };
}

/**
 * 检查提取出的文本是否够用。
 *
 * 最常见的情况是**扫描件**:PDF 里其实是图片,没有文字层,提取出来几乎为空。
 * 这种情况必须给出明确的引导,而不是让模型对着一堆空白瞎编。
 */
function assertUseful(text: string, fileName: string, pages?: number): void {
  if (text.length >= MIN_USEFUL_TEXT_LENGTH) return;

  const pageInfo = pages !== undefined ? `(${pages} 页)` : '';
  throw new ResumeParseError(
    `从 ${fileName}${pageInfo} 里几乎没提取到文字(只有 ${text.length} 个字符)`,
    '这通常说明它是扫描件或图片型 PDF,里面没有文字层。' +
      '两个办法:① 把简历内容直接粘贴到文本框;② 用 Word 重新导出一份 PDF 再上传。',
  );
}
