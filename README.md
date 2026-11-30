# Interview Coach · AI 模拟面试

从简历出发，练习 AI 应用开发岗位的面试。支持粘贴项目经历、上传 PDF / TXT / Markdown，或直接开始通用练习。

**[在线演示](https://interview-coach-ui.netlify.app/)** · 建议用虚构或脱敏简历体验。

- **正式模拟**：面试过程中以提问为主，结束后生成复盘。
- **逐轮陪练**：追加针对回答的点评和改进建议。
- **练习历史**：复盘与练习记录可在当前浏览器回看。

## 本地运行

需要 Node.js 22.13+ 和 pnpm。页面本身无需密钥；简历解析、面试和报告使用 DeepSeek API。

```bash
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

在 `.env.local` 中填入自己的 `DEEPSEEK_API_KEY`，再访问 [localhost:3000](http://localhost:3000)。
部署时把它设为服务端环境变量，不要加 `NEXT_PUBLIC_` 前缀，也不要提交实际值。

技术栈：Next.js App Router、React、TypeScript、Tailwind CSS、Vercel AI SDK 和 Zod。

这是独立的作品集展示快照，不包含原仓库历史、内部运维脚本、部署凭据或个人简历文件。提交给模型的简历和回答会发送到 API 服务供本次面试处理。
