import { SYSTEM_PROMPT, buildUserPrompt } from './prompt';

const DEFAULT_BASE = 'https://open.bigmodel.cn/api/paas/v4';
const DEFAULT_MODEL = 'glm-4-flash';

export function aiKey() {
  return process.env.AI_API_KEY || process.env.ZHIPU_API_KEY || '';
}

export function aiConfigured() {
  return Boolean(aiKey());
}

/** 把模型返回的文本里可能带的 ```json 围栏和废话剥掉，只留 JSON 本体 */
export function extractJson(raw) {
  if (!raw) return null;
  let text = String(raw).trim();
  text = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  const body = text.slice(start, end + 1);
  try {
    return JSON.parse(body);
  } catch {
    // 常见毛病：中文引号、尾逗号
    const fixed = body
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/,\s*([}\]])/g, '$1');
    try {
      return JSON.parse(fixed);
    } catch {
      return null;
    }
  }
}

/** 只保留我们认识的字段，防止模型乱吐东西把页面搞崩 */
export function normalize(obj, content) {
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const arr = (v, max) =>
    Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 40)).slice(0, max) : [];
  const type = ['灵感', '错题', '待办', '素材'].includes(obj?.type) ? obj.type : '灵感';
  return {
    type,
    tags: arr(obj?.tags, 5),
    summary: str(obj?.summary, 80) || String(content || '').slice(0, 40),
    todos: arr(obj?.todos, 3),
    knowledge_point: str(obj?.knowledge_point, 60),
    schedule_hint: str(obj?.schedule_hint, 40),
    emotion: str(obj?.emotion, 12),
  };
}

/** 调远端大模型；失败抛错，由上层决定是否退回本地规则 */
export async function callModel({ content, scene }) {
  const key = aiKey();
  if (!key) throw new Error('NO_KEY');

  const base = (process.env.AI_BASE_URL || DEFAULT_BASE).replace(/\/$/, '');
  const model = process.env.AI_MODEL || DEFAULT_MODEL;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);

  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: buildUserPrompt({ content, scene }) },
        ],
      }),
    });

    const text = await res.text();
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
    }

    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error('返回不是 JSON：' + text.slice(0, 200));
    }

    const raw = payload?.choices?.[0]?.message?.content;
    const obj = extractJson(raw);
    if (!obj) throw new Error('模型没吐出可解析的 JSON：' + String(raw).slice(0, 200));
    return obj;
  } finally {
    clearTimeout(timer);
  }
}
