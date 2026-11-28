/* ================= 回看调度 =================
 * 模型给的 schedule_hint 是一句中文（「明晚自习」「周末复盘」「三天内」），
 * 这里把它落成一个具体的时间点，不依赖任何新数据库列：
 *   dueAt = created_at 的日期 + hint 解析出的天数与时刻
 * 「已看过」写回 ai_result.reviewedAt，「明天再说」写回 ai_result.snoozedUntil。
 * 纯函数、无依赖，服务端和浏览器都能跑。
 */

const CN_DIGIT = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const NUM_TOKEN = '(\\d+|[零一二两三四五六七八九十半]+)';

function cnToNum(raw) {
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return Number(raw);
  if (raw === '半') return 0.5;
  if (CN_DIGIT[raw] != null) return CN_DIGIT[raw];
  const m = raw.match(/^([一二两三四五六七八九])?十([一二三四五六七八九])?$/);
  if (m) {
    const tens = m[1] ? CN_DIGIT[m[1]] : 1;
    const ones = m[2] ? CN_DIGIT[m[2]] : 0;
    return tens * 10 + ones;
  }
  return null;
}

export function parseAI(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

/* ---------------- 时刻 ---------------- */

const TIME_RULES = [
  [/早读|早上|早自习|清晨|早晨|一早|明早|今早|早起/, 7, 0],
  [/上午/, 9, 30],
  [/中午|午饭|午休|晌午|午间/, 12, 30],
  [/下午|课间|午后|放学后/, 15, 30],
  [/傍晚|晚饭|黄昏/, 18, 0],
  [/晚自习|晚上|明晚|今晚|睡前|夜里|夜|晚安/, 20, 30],
];

function pickTime(text) {
  for (const [re, h, m] of TIME_RULES) {
    if (re.test(text)) return { hour: h, minute: m };
  }
  return { hour: 20, minute: 0 }; // 没写时刻：当晚八点
}

/* ---------------- 天数 ---------------- */

const DAY_RULES = [
  [/大后天/, 3],
  [/后天/, 2],
  [/明天|明日|明早|明晚|明晨|明儿|次日|隔天|明天早上/, 1],
  [/今天|今早|今晚|今夜|今儿|当天|马上|立刻|现在|待会|等会|一会儿|下课|回宿舍/, 0],
  [/下下周|下下个?星期|下下个?礼拜/, 14],
  [/下周|下个?星期|下个?礼拜/, 7],
  [/两周|半个月|两个星期|两个礼拜/, 14],
  [/一个月|下个月|月底/, 30],
  [/一周|一个星期|一个礼拜|七天|7天/, 7],
  [/这几天|近几天|三天内|这周内|本周内/, 3],
];

const WEEKDAY = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };

/** 距下一个星期几还有几天（今天算 0 的话就顺延一周） */
function daysUntilWeekday(from, target) {
  const d = from.getDay();
  let diff = (target - d + 7) % 7;
  if (diff === 0) diff = 7;
  return diff;
}

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/**
 * 解析「建议回看时间」
 * @returns {{dueAt: Date, days: number|null, hour: number, minute: number, confidence: 'high'|'low'|'none', hint: string, matched: string}}
 */
export function parseScheduleHint(hint, createdAtIso) {
  const base = createdAtIso ? new Date(createdAtIso) : new Date();
  const safeBase = Number.isNaN(base.getTime()) ? new Date() : base;
  const text = String(hint || '').replace(/\s+/g, '');

  let days = null;
  let matched = '';

  if (/周末/.test(text)) {
    // 今天就是周六/周日 → 这个周末还没过完，算今天；否则算下一个周六
    const dow = safeBase.getDay();
    days = dow === 0 || dow === 6 ? 0 : daysUntilWeekday(safeBase, 6);
    matched = '周末';
  } else if (/星期六|周六/.test(text)) {
    days = safeBase.getDay() === 6 ? 0 : daysUntilWeekday(safeBase, 6);
    matched = '周六';
  } else {
    const wd = text.match(/(?:周|星期|礼拜)([一二三四五六日天])/);
    if (wd) {
      days = daysUntilWeekday(safeBase, WEEKDAY[wd[1]]);
      matched = wd[0];
    }
  }

  if (days === null) {
    for (const [re, d] of DAY_RULES) {
      if (re.test(text)) {
        days = d;
        matched = text.match(re)[0];
        break;
      }
    }
  }

  if (days === null) {
    const m = text.match(new RegExp(NUM_TOKEN + '\\s*[天日](?:之?[后内]|以后)'));
    if (m) {
      const n = cnToNum(m[1]);
      if (n != null) {
        days = n;
        matched = m[0];
      }
    }
  }

  const { hour, minute } = pickTime(text);
  const due = new Date(safeBase);
  due.setHours(hour, minute, 0, 0);
  due.setDate(due.getDate() + (days == null ? 1 : days));

  // 「今晚」但记的时候已经过了那个点 → 顺延到第二天同一时刻
  if (days === 0 && due.getTime() < safeBase.getTime()) {
    due.setDate(due.getDate() + 1);
  }

  const confidence = days != null ? 'high' : text ? 'low' : 'none';
  return { dueAt: due, days, hour, minute, confidence, hint: text, matched };
}

/** 一条灵感该在什么时候被回看；已 snooze 的取更晚的那个 */
export function dueAtOf(item) {
  const ai = parseAI(item?.ai_result);
  const base = parseScheduleHint(ai.schedule_hint, item?.created_at).dueAt;
  if (ai.snoozedUntil) {
    const s = new Date(ai.snoozedUntil);
    if (!Number.isNaN(s.getTime()) && s.getTime() > base.getTime()) return s;
  }
  return base;
}

/** 人话版到期描述：逾期 2 天 / 今天 20:30 / 明天 07:00 / 3月4日 20:00 */
export function describeDue(dueAt, now = new Date()) {
  if (!dueAt) return '';
  const hm = `${String(dueAt.getHours()).padStart(2, '0')}:${String(dueAt.getMinutes()).padStart(2, '0')}`;
  const dayDiff = Math.round((startOfDay(dueAt) - startOfDay(now)) / 86400000);
  if (dayDiff < 0) return `逾期 ${-dayDiff} 天`;
  if (dayDiff === 0) return `今天 ${hm}`;
  if (dayDiff === 1) return `明天 ${hm}`;
  if (dayDiff === 2) return `后天 ${hm}`;
  return `${dueAt.getMonth() + 1}月${dueAt.getDate()}日 ${hm}`;
}

/**
 * 分桶：逾期的、今天的、三天内的、更远的、已回看的
 * 逾期 = 到期日早于今天（同一天内过期不算逾期，当天还能看）
 */
export function buildBuckets(items) {
  const now = new Date();
  const todayStart = startOfDay(now);
  const todayEnd = new Date(todayStart);
  todayEnd.setHours(23, 59, 59, 999);
  const soonEnd = new Date(todayStart);
  soonEnd.setDate(soonEnd.getDate() + 3);
  soonEnd.setHours(23, 59, 59, 999);

  const out = { overdue: [], today: [], soon: [], later: [], reviewed: [] };

  for (const it of items || []) {
    const ai = parseAI(it.ai_result);
    if (ai.reviewedAt) {
      out.reviewed.push(it);
      continue;
    }
    const due = dueAtOf(it);
    if (!due) continue;
    const t = due.getTime();
    if (t < todayStart.getTime()) out.overdue.push(it);
    else if (t <= todayEnd.getTime()) out.today.push(it);
    else if (t <= soonEnd.getTime()) out.soon.push(it);
    else out.later.push(it);
  }

  const byDue = (a, b) => dueAtOf(a) - dueAtOf(b);
  out.overdue.sort(byDue);
  out.today.sort(byDue);
  out.soon.sort(byDue);
  out.later.sort(byDue);
  return out;
}

/** 今天（含逾期没处理的）该回看几条 —— 首页横幅用这个数 */
export function countDueToday(items) {
  const b = buildBuckets(items);
  return b.overdue.length + b.today.length;
}

/** 明天 20:00，用于「明天再说」 */
export function tomorrowEvening(now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(20, 0, 0, 0);
  return d;
}
