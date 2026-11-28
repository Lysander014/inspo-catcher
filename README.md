# 灵感捕手 InspoCatcher · 学生版 V1.2

一个真的能跑、能上线、能演示的网站：**输入碎片 → AI 整理成结构化结果 → 存进自己的灵感库 → 可筛选可导出**。

不是静态假页面。账号、数据库、AI 接口、部署，四件事都做了，只是**没配密钥时自动降级到演示模式**，所以你今天就能打开看效果。

---

## 一、30 秒跑起来

```powershell
cd C:\Users\Administrator\Documents\deepseek-harness\default-workspace\inspo-catcher
npm install
npm run dev
```

浏览器打开 <http://localhost:3210> 。

> 端口是 **3210**（不是 3000）—— 本机 3000 常被别的程序占着（比如 SnowLuma/QQ 桥接），`npm run dev` 默认跟着 package.json 走 3210。想临时换：`npm run dev -- -p 3211`。

> 现在打开就是**演示模式**：AI 用本地规则引擎、数据存浏览器 localStorage。功能闭环完整，只是数据不上云、AI 不是真大模型。

---

## 二、两种模式的区别

| | 演示模式（现在） | 真实模式（填完 .env.local） |
|---|---|---|
| 账号 | 不需要 | 邮箱注册 + 登录，Supabase Auth |
| 数据 | 这台电脑的这个浏览器 | Supabase 云数据库，换设备可见 |
| 多用户 | 只有你 | 每个账号互相隔离（RLS 行级安全） |
| AI | 本地关键词规则（离线也能跑） | 智谱 GLM-4-Flash / 任意 OpenAI 兼容模型 |
| 适合 | 答辩前试手感、断网演示 | 给试用同学开号、正式收数据 |

**降级逻辑写死在 `app/api/ai-process/route.js`**：有 Key 就调模型，模型超时或报错就静默回落到本地规则，页面永远不白屏。答辩现场网络抽风也不会翻车。

---

## 三、接上真数据库（约 10 分钟）

1. **建项目**：<https://supabase.com> → New Project → 名字 `inspo-catcher` → 记下数据库密码 → 等 2 分钟。
2. **建表**：左侧 **SQL Editor** → New query → 把 [`supabase/schema.sql`](supabase/schema.sql) 全文粘进去 → **Run**。
   - 跑完会得到 `inspirations` 表 + 4 条行级安全策略（每人只能看自己的）。
3. **拿密钥**：Project Settings → API → 复制 **Project URL** 和 **anon public** key。
4. **填环境变量**：
   ```powershell
   Copy-Item .env.local.example .env.local
   ```
   用记事本或 VS Code 打开 `.env.local`，填这两行：
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...
   ```
5. **重启**：`Ctrl+C` 停掉，再 `npm run dev`（环境变量是启动时读的，不重启不生效）。
6. 打开 `/login` 注册一个账号 → 收邮件点确认（或去 Authentication → Providers → Email 关掉 *Confirm email* 省这一步）→ 回首页记一条。

---

## 四、接上真 AI（约 5 分钟）

1. <https://bigmodel.cn> 注册 → 控制台 → API Keys → 新建。
2. `.env.local` 里填：
   ```env
   ZHIPU_API_KEY=你的key
   ```
3. 重启。首页结果卡右上角会从「本地规则引擎」变成「AI 模型」。

想换别的模型（DeepSeek / 通义 / 本地 Ollama），不用改代码，只加三个变量：

```env
AI_BASE_URL=https://api.deepseek.com/v1
AI_MODEL=deepseek-chat
AI_API_KEY=sk-xxxx
```

---

## 五、部署上线（Vercel，20 分钟）

```powershell
git init
git add .
git commit -m "InspoCatcher V1.0"
# 先在 GitHub 建一个空仓库，把它给你的地址填进来：
git remote add origin https://github.com/你的用户名/inspo-catcher.git
git push -u origin main
```

然后 <https://vercel.com> → Add New → Project → 导入这个仓库 → 在 **Environment Variables** 里把 `.env.local` 的三项原样贴进去 → Deploy。两分钟后拿到 `xxx.vercel.app`。

> `.env.local` 不会上传（已在 `.gitignore` 里）。密钥只存在 Vercel 后台和你的本机。

---

## 六、文件地图（只讲你改得到的）

```
inspo-catcher/
├─ app/
│  ├─ page.jsx                 首页：场景选择 + 输入 + 结果展示
│  ├─ review/page.jsx          回看：到期排队 + 看过了 / 明天再说
│  ├─ history/page.jsx         灵感库：筛选/搜索/删除/导出 Markdown
│  ├─ login/page.jsx           登录注册
│  ├─ globals.css              全部样式（改颜色只改顶部 :root 变量）
│  └─ api/ai-process/route.js  AI 整理接口（服务端，密钥不出后端）
├─ components/NavBar.jsx       顶部导航
├─ lib/
│  ├─ prompt.js                ★ 想让 AI 换个整理方式，改这里
│  ├─ ai.js                    调模型 + 剥 JSON + 字段白名单
│  ├─ fallback.js              没 Key 时的本地规则引擎
│  ├─ review.js                ★ 回看调度：把「明晚自习」这类中文落成具体时间
│  ├─ store.js                 数据层（Supabase ↔ localStorage 自动切换）
│  └─ supabase.js              客户端连接
├─ supabase/schema.sql         建表 SQL
└─ .env.local.example          环境变量模板
```

**改 AI 输出字段的顺序**：`lib/prompt.js` 改 JSON 描述 → `lib/ai.js` 的 `normalize()` 放行新字段 → 页面上渲染它。三处一起改，不然新字段会被白名单丢掉。

---

## 七、10 分钟演示脚本（给老师或同学看，照着点）

| 时间 | 动作 | 要说的话 |
|---|---|---|
| 0:00–0:40 | 首页停住 | 「高中生真正丢掉的不是灵感，是**记录成本**。写日记要 10 分钟，记一条碎片只要 10 秒。」 |
| 0:40–2:30 | 点「塞个示例」→ AI 整理 | 「一句话进去，出来的不是摘要，是**分层结果**：类型、标签、待办、知识点、什么时候回看。」 |
| 2:30–3:30 | 换成「明天英语默写 + 物理报告 + 问老师动量」再整理 | 展示同一条内容被判成「待办」并拆出 3 条可执行动作 —— 这是和记事本的本质区别 |
| 3:30–4:30 | 打开灵感库，按「错题」筛、搜「二次函数」 | 「一周后你搜『二次函数』，看到的不只是原话，还有当时漏掉的开口方向讨论。」 |
| 4:30–5:30 | 回首页 → 📷 传图片（或直接 Ctrl+V 粘一张错题截图）→ 识别并整理 | 「最要命的是抄题。拍照丢进去，它先把题干读成文字，再走同一条整理管线 —— 抄题这一步被删掉了。」 |
| 5:30–6:00 | 导出 MD | 「数据是你的，随时能带走，不锁在你家服务器里。」 |
| 6:00–7:30 | 讲技术选型 | Next.js + Supabase + Vercel，全部免费额度内；AI 有兜底，断网也能用 |
| 7:30–8:30 | 讲边界 | 不猜你心思、不替你决策，只做「整理 + 提醒」；数据行级隔离，别人看不到你的 |
| 8:30–10:00 | 要资源 | 指导教师（需要有人帮我把关「学生数据合规」）、5–10 人试用班、1–3 万启动经费（AI 调用 + 域名 + 一年托管） |

演示前务必跑一次：`npm run dev` → 记 3 条 → 关掉浏览器再打开，确认数据还在。

---

## 八、常见报错

| 现象 | 原因与解法 |
|---|---|
| `Module not found` | 没装依赖，`npm install` |
| 页面空白 / 报 `supabaseUrl is required` | `.env.local` 名字写错或没重启 dev |
| 登录成功但看不到数据 | schema.sql 没跑，或 RLS 策略缺失 → 重跑一遍 SQL |
| AI 那栏显示「本地规则引擎」 | 没填 `ZHIPU_API_KEY`，或额度用完，看终端日志 |
| 注册后登录提示邮箱未验证 | 去邮箱点确认，或关掉 Supabase 的 Confirm email |
| 部署后页面白 | Vercel 后台没配环境变量，配完要 **Redeploy** |
| `npm run dev` 端口占用 | 默认已经是 3210；还被占就 `npm run dev -- -p 3211` |

---

## 九、下一步（按这个顺序，别一次做完）

- ~~**V1.1** 图片上传：错题拍照 → 智谱 GLM-4V 识别题干 → 走同一条整理管线~~ ✅ 已完成（见十一）
- ~~**V1.2** 提醒：`schedule_hint` 落成具体时间 → 到期自动排队回看~~ ✅ 已完成（见十二）
- **V1.3** 对话式连续记录：一次说不完，分几段发，最后合并成一条
- **V1.4** 每日提醒：到点把「今天该回看」推给邮箱/微信（需要推送通道，先用站内横幅顶着）
- **V2.0** 硬件联动（拿到经费再做）

---

## 十、配置自检（填完 .env.local 先跑这个）

双击 **检查配置.cmd**，或在该目录执行 `node check-config.mjs`。

它会在 30 秒内逐项告诉你：

| 检查项 | 通过的样子 | 不通过的常见原因 |
|---|---|---|
| Supabase URL | 格式 `https://xxxx.supabase.co` | 多带了路径或斜杠 |
| anon key | `eyJ...`（旧版）或 `sb_publishable_...`（新版） | 复制成了 secret / service_role |
| 数据库连接 | 200，表存在 | 表没建（去跑 schema.sql）、key 跟项目对不上 |
| AI 接口 | 模型回一句「收到」 | Key 无效、免费额度用完、网络挂了代理 |

四项全绿 → 重启 `启动.cmd` 就是真账号 + 真 AI。有一项黄或红也不要慌：网站会自动降级，照样能演示。

---

## 十一、图片识别（V1.1，已完成）

### 四种进法
1. 点 **📷 传图片** 选文件
2. 直接把图片**拖进**输入卡片（卡片会亮虚线框）
3. 在输入框里 **Ctrl+V 粘截图**（微信/QQ 截图直接粘）
4. 手机上点传图片会调起相机

### 它做了什么
1. 浏览器端先把图压到长边 1400px 的 JPEG（约 100–250KB），手机原图也不会卡
2. 发给 `/api/ai-process`，走视觉模型 `glm-4v-flash`
3. 模型先读图里的题干（写进 `ocr` 字段），再按同一套 JSON 输出类型/标签/待办/知识点
4. 结果卡多一块「图片里读到的」，历史页也能看到原文

### 想换模型 / 想更准
在 `.env.local` 加一行就行，不用改代码：

```env
AI_VISION_MODEL=glm-4v-plus     # 更准但收费；不填默认 glm-4v-flash（免费）
```

### 失败时的兜底顺序
```
视觉模型失败 + 你另外写了字 → 用文字走文本模型 → 再不行走本地规则
视觉模型失败 + 只有图       → 返回「图片识别失败，请重试」，不编造内容
没配 AI Key                → 明确提示图片识别需要 Key，纯文本照样能用
```

### 一个已知限制
Vercel **免费版**函数上限 10 秒，识别一张错题图实测 5–8 秒，接近上限。线上如果偶发超时，本地演示不受影响（本地不限时）。

---

## 十二、回看（V1.2，已完成）

记下来的东西不会自己变有用 —— 得在对的时候再出现一次。**回看页（导航第二项）** 就是干这个的：把每条记录按「它自己写的建议回看时间」排好队，逾期的排最前。

### 时间是怎么算出来的（没加数据库列）

`ai_result.schedule_hint` 是模型给的一句中文（「明晚自习」「周末复盘」「三天内」）。`lib/review.js` 把它解析成天数 + 时刻，叠在 `created_at` 上：

| 它写的 | 算成 |
|---|---|
| 今天 / 今晚 / 马上 | 当天 20:30（已过点就顺延到明天） |
| 明天 / 明早 / 明晚 | +1 天，早读 07:00、晚上 20:30 |
| 后天 / 大后天 | +2 / +3 天 |
| 三天内 / 这周内 | +3 天 |
| 周末 / 周六 | 本周还没过完就算今天，否则下个周六 |
| 下周一早读 | 下个周一 07:00 |
| 一周后 / 半个月 / 一个月 | +7 / +14 / +30 天 |
| 没写 / 看不懂 | +1 天 20:00（当「明天再看一眼」） |

时刻按词判：早读 07:00、上午 09:30、中午 12:30、课间 15:30、傍晚 18:00、晚自习 20:30，其余按 20:00。

### 页面上能做什么

- **逾期没看的** 排最前，左边红边 + 「逾期 N 天」
- **✓ 看过了** → 写进 `ai_result.reviewedAt`，那条移出队列，进「已经回看过的」折叠区
- **明天再说** → 写进 `ai_result.snoozedUntil`（明天 20:00），到期自动浮上来
- **回到原始内容** → 展开看当初到底写了什么、图里读到什么
- 每条都标着 **当初写的是「明晚自习」**，让你知道这个时间是谁定的

首页顶部还有一条横幅：今天有待回看的就显示「今天有 N 条在等你回看」，点它直接进回看页。

### 为什么不用新数据库列

`schema.sql` 一行没改 —— 已看/推迟都写在 `ai_result` 这个 jsonb 里。好处是你不用重跑 SQL，演示模式（localStorage）也一模一样能用；等以后真要做「按时间范围查库」再补列也不迟。

### 验证它真的在跑

1. 首页记一条，内容随便写，但让它被判定出时间（例：「数学错题，二次函数求最值总错，今晚睡前再看一遍」）
2. 打开导航里的 **回看**
3. 如果 `schedule_hint` 是「今晚」，这条应该出现在「今天到期」里；点 **看过了** → 它会移到下面的「已经回看过的」
4. 刷新页面，状态还在 = 写库成功

### 一个已知限制

日期解析是**规则引擎**，不是模型。极少数说法它认不出（比如「期中考试前一周」会被当成「一周后」）。想更准有两个办法：改 `lib/review.js` 的 `DAY_RULES` 表加规则，或者在 `lib/prompt.js` 里要求模型把 `schedule_hint` 写成标准句式（「明天晚上」「三天后」）。
