/**
 * 灵感捕手 · 配置自检（双击「检查配置.cmd」或 node check-config.mjs 运行）
 * 作用：填完 .env.local 后，30 秒内告诉你三个值到底对不对、表建没建。
 * 不依赖任何 npm 包，只用 Node 自带的 fetch。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENV_FILE = path.join(HERE, '.env.local');
const TIMEOUT = 20000;

const COLOR = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code) => (s) => (COLOR ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const C = {
  ok: paint('32'),
  bad: paint('31'),
  warn: paint('33'),
  dim: paint('90'),
  bold: paint('1'),
};

function parseEnv(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 0) continue;
    const k = line.slice(0, i).trim();
    let v = line.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

async function get(url, headers) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 非 JSON */ }
  return { status: res.status, text, json };
}

async function post(url, headers, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 非 JSON */ }
  return { status: res.status, text, json };
}

const results = [];
function record(name, level, message, fix) {
  results.push({ name, level, message, fix });
  const tag = level === 'ok' ? C.ok('✅ 通过') : level === 'warn' ? C.warn('⚠️  注意') : C.bad('❌ 失败');
  console.log(`${tag}  ${C.bold(name)}`);
  console.log(`      ${message}`);
  if (fix) console.log(`      ${C.dim('→ ' + fix)}`);
  console.log('');
}

async function main() {
  console.log('');
  console.log(C.bold('灵感捕手 · 配置自检'));
  console.log(C.dim('检查 .env.local 里三项是否填对、Supabase 表是否建好'));
  console.log('');

  if (!fs.existsSync(ENV_FILE)) {
    record('配置文件', 'fail', '.env.local 不存在。',
      '复制 .env.local.example 为 .env.local 再填。');
    return summary();
  }

  const env = parseEnv(fs.readFileSync(ENV_FILE, 'utf8'));
  const url = (env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anon = (env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  const zhipu = (env.ZHIPU_API_KEY || '').trim();
  // 想换模型时可用这三项覆盖（默认走智谱）
  const aiBase = (env.AI_BASE_URL || '').trim().replace(/\/+$/, '');
  const aiModel = (env.AI_MODEL || '').trim();
  const aiKey = (env.AI_API_KEY || '').trim();

  // ---------- 1. Supabase URL ----------
  if (!url) {
    record('Supabase URL', 'warn', '空着 → 网站会以「演示模式」运行（数据存浏览器本地）。',
      '要真账号就填 https://xxxx.supabase.co');
  } else if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) {
    record('Supabase URL', 'fail', `格式看着不对：${url}`,
      '应该是 https://项目编号.supabase.co，没有多余的路径和斜杠。');
  } else {
    record('Supabase URL', 'ok', url, null);
  }

  // ---------- 2. anon key 格式 ----------
  let anonLooksOk = false;
  if (!anon) {
    record('Supabase anon key', 'warn', '空着 → 演示模式。',
      'Project Settings → API Keys → 复制 anon public（或 publishable）那一条。');
  } else if (anon.startsWith('sb_publishable_')) {
    anonLooksOk = true;
    record('Supabase anon key', 'ok', `新版 publishable key（${anon.length} 字符）`, null);
  } else if (anon.startsWith('eyJ') && anon.length > 100) {
    anonLooksOk = true;
    record('Supabase anon key', 'ok', `旧版 JWT anon key（${anon.length} 字符）`, null);
  } else if (anon.startsWith('sb_secret_') || anon.startsWith('service_role')) {
    record('Supabase anon key', 'fail', '这是一条 secret / service_role key，权限太大，不能放前端。',
      '换成 anon public 或 sb_publishable_ 开头的那条。');
  } else {
    record('Supabase anon key', 'fail', `既不像 JWT 也不像 publishable key（${anon.length} 字符）。`,
      '确认复制完整，没漏字符、没带引号。');
  }

  // ---------- 3. 真连一次数据库 ----------
  if (url && anon && anonLooksOk) {
    const api = `${url}/rest/v1/inspirations?select=id&limit=1`;
    // 新版 publishable key 不是 JWT，只能放 apikey 头；当 Bearer 用会被判「签名无效」
    const headers = anon.startsWith('eyJ')
      ? { apikey: anon, authorization: `Bearer ${anon}` }
      : { apikey: anon };
    try {
      const r = await get(api, headers);
      if (r.status === 200) {
        record('数据库连接', 'ok', '能连上 Supabase，inspirations 表存在（未登录返回空数组是正常的，RLS 在起作用）。', null);
      } else if (r.status === 404 && r.json && r.json.code === '42P01') {
        record('数据库连接', 'fail', '连上了，但 inspirations 表不存在。',
          'Supabase 左侧 SQL Editor → New query → 粘贴 supabase/schema.sql 全部内容 → Run。');
      } else if (r.json && r.json.code === '42501') {
        record('数据库连接', 'fail', '表建好了，但没有给 anon / authenticated 授权（42501 permission denied）。',
          '这是新版 Supabase 的默认行为：SQL Editor 里跑 supabase/schema.sql 末尾「权限」那几行 grant。');
      } else if (r.status === 401 || r.status === 403) {
        record('数据库连接', 'fail', `被拒绝（HTTP ${r.status}）：key 和项目对不上，或 key 已轮换。`,
          '回 Project Settings → API 重新复制 key，注意别把别的项目的 key 贴进来。');
      } else if (r.status === 400 && r.text.includes('relation')) {
        record('数据库连接', 'fail', '表不存在（400）。', '去 SQL Editor 跑 schema.sql。');
      } else {
        record('数据库连接', 'warn', `HTTP ${r.status}：${r.text.slice(0, 200)}`,
          '把这个状态码发我，我判断是 URL、key 还是表的问题。');
      }
    } catch (e) {
      record('数据库连接', 'fail', `请求没发出去：${e.message}`,
        '多半是 URL 写错（域名不存在）或本机网络/代理拦了。');
    }
  } else {
    record('数据库连接', 'warn', 'URL 或 key 没就绪，跳过实测。', null);
  }

  // ---------- 4. AI 接口 ----------
  const useAI = aiKey && aiBase && aiModel; // ③ 号覆盖项
  const endpoint = useAI ? `${aiBase}/chat/completions` : 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
  const key = useAI ? aiKey : zhipu;
  const model = useAI ? aiModel : 'glm-4-flash';
  const who = useAI ? `自定义模型 ${model}` : `智谱 ${model}`;

  if (!key) {
    record('AI 接口', 'warn', '没填 Key → AI 整理走本地规则引擎（lib/fallback.js），效果差一截但能演示。',
      'bigmodel.cn → 控制台 → API Keys → 新建，key 形如 xxxx.yyyy。');
  } else {
    try {
      const r = await post(endpoint, { authorization: `Bearer ${key}` }, {
        model,
        messages: [{ role: 'user', content: '只回复两个字：收到' }],
        max_tokens: 8,
        temperature: 0,
      });
      if (r.status === 200 && r.json && r.json.choices) {
        const said = (r.json.choices[0]?.message?.content || '').trim().replace(/\s+/g, ' ');
        record('AI 接口', 'ok', `${who} 正常应答（"${said.slice(0, 20)}"）。`, null);
      } else if (r.status === 401) {
        record('AI 接口', 'fail', `Key 无效（401）。${r.text.slice(0, 160)}`,
          '重新复制一次 Key，别带空格；确认是在同一账号下创建的。');
      } else if (r.status === 429) {
        record('AI 接口', 'warn', `额度或频率限制（429）。${r.text.slice(0, 160)}`,
          '免费额度烧完了就换 Key 或隔天再试；本地兜底仍能跑。');
      } else {
        const code = r.json?.error?.code ?? r.json?.code ?? '';
        record('AI 接口', 'warn', `HTTP ${r.status} ${code}：${r.text.slice(0, 200)}`,
          '把这段发我，我判断是模型名、余额还是 Key 的问题。');
      }
    } catch (e) {
      record('AI 接口', 'fail', `请求没发出去：${e.message}`,
        '检查网络；如果挂了代理，试试关掉再跑一次。');
    }
  }

  summary(results, { url, anon, zhipu, useAI });
}

function summary(results, cfg) {
  const fail = results.filter((r) => r.level === 'fail').length;
  const warn = results.filter((r) => r.level === 'warn').length;
  console.log(C.dim('─'.repeat(56)));
  if (fail === 0 && warn === 0) {
    console.log(C.ok(C.bold('全绿。重启网站就能用真账号 + 真 AI：')));
    console.log('  双击 启动.cmd，或在该目录执行  npm.cmd run dev');
    console.log('  打开 http://localhost:3000/login → 注册一个账号试试');
  } else if (!cfg?.url && !cfg?.anon && !cfg?.zhipu) {
    console.log(C.warn(C.bold('全部空着 —— 现在是「演示模式」，能完整演示，数据只存这台电脑。')));
    console.log('  答辩只想稳：这样也能讲；要真账号就按上面每条的提示填。');
  } else if (fail === 0) {
    console.log(C.warn(C.bold(`没有硬错误，但有 ${warn} 项没就绪：网站会部分降级运行（能用）。`)));
  } else {
    console.log(C.bad(C.bold(`有 ${fail} 项失败，先按上面 ❌ 后面的提示改，再跑一次这个自检。`)));
  }
  console.log('');
}

main().catch((e) => {
  console.error('自检脚本自己崩了：', e);
  process.exitCode = 1;
});
