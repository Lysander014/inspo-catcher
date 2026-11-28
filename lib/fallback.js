/**
 * 兜底分析器：没配 AI Key 的时候也能演示。
 * 纯规则、不联网、毫秒级 —— 答辩现场断网也不怕。
 *
 * 设计原则：宁可保守，也不要编造。
 *  - 类型用"打分投票"，避免一个关键词就定死；
 *  - 待办只从真有动作词的短句里取，取不到就空着；
 *  - 标签只收 2~6 字、不含虚词的实词块。
 */

const SUBJECTS = [
  ['数学', ['数学', '函数', '导数', '数列', '三角', '立体几何', '解析几何', '概率', '向量', '不等式', '二次', '方程', '圆锥']],
  ['语文', ['语文', '作文', '文言文', '古诗', '默写', '议论文', '阅读理解', '素材积累']],
  ['英语', ['英语', '单词', '语法', '完形', '听力', '时态', '从句', '音标']],
  ['物理', ['物理', '受力', '电场', '磁场', '动量', '能量守恒', '牛顿', '电路', '光学', '加速度']],
  ['化学', ['化学', '配平', '摩尔', '氧化', '还原', '溶液', '有机物', '元素周期']],
  ['生物', ['生物', '遗传', '细胞', '光合', '呼吸作用', '基因', '生态系统']],
  ['历史', ['历史', '朝代', '改革', '革命', '条约', '战争']],
  ['地理', ['地理', '气候', '洋流', '地形', '时区', '人口', '城市化']],
  ['政治', ['政治', '哲学', '经济生活', '法治', '唯物']],
];

const KNOWLEDGE = [
  ['一元二次函数求最值', ['二次函数', '顶点', '开口方向']],
  ['数列通项与求和', ['数列', '通项', '等差', '等比']],
  ['导数与单调性', ['导数', '单调', '极值']],
  ['三角函数化简', ['三角', '正弦', '余弦']],
  ['平面向量数量积', ['向量', '数量积']],
  ['电磁感应', ['电磁感应', '楞次', '感应电流']],
  ['动量守恒', ['动量', '碰撞']],
  ['牛顿第二定律', ['牛顿', '加速度', '受力分析']],
  ['化学方程式配平', ['配平', '方程式']],
  ['遗传定律', ['遗传', '孟德尔', '自由组合']],
  ['英语定语从句', ['定语从句', 'which', 'who']],
  ['文言文实词', ['文言文', '实词', '虚词', '翻译']],
];

// 强信号权重 2，弱信号权重 1
const TYPE_SIGNALS = {
  错题: [
    [2, ['做错', '算错', '写错', '错在', '扣了', '扣分', '不会做', '没思路', '老是错', '又错', '答案不对', '审题', '失分']],
    [1, ['错题', '订正', '错因']],
  ],
  待办: [
    [2, ['记得', '待办', '要交', '截止', '明天', '后天', '下周', '下周前', '之前要', '还没交']],
    [1, ['复习', '预习', '背', '整理', '问老师', '要']],
  ],
  素材: [
    [2, ['看到', '读到', '一句', '文章', '视频', '纪录片', '名言', '观点', '可以写进作文']],
    [1, ['素材', '比喻', '例子']],
  ],
  灵感: [
    [2, ['想到', '突然想', '我在想', '会不会', '是不是', '如果我', '或许', '也许', '突然觉得']],
    [1, ['灵感', '点子', '想法', '假如']],
  ],
};

const STOP = new Set([
  '的', '了', '是', '我', '你', '他', '她', '它', '在', '和', '就', '都', '也', '很', '还', '有', '这', '那',
  '一个', '一下', '这个', '那个', '什么', '怎么', '因为', '所以', '但是', '然后', '今天', '刚才', '现在',
  '感觉', '觉得', '好像', '真的', '特别', '比较', '需要', '应该', '可以', '自己', '事情', '东西',
]);

const BAD_CHARS = /[的了着过吗呢吧啊我你他她它会把被而就都也还很这那怎是不]|^(如果|其实|所以)/;

// 叙述性动词/虚词开头或包含的块，不适合当标签
const TAG_BAN = /想|说|看|听|觉|应该|可以|如果|会不会|突然|然后|但是/;

const ACTIONS = ['背', '写', '做', '问', '查', '整理', '复习', '预习', '订正', '抄', '练', '刷', '找', '记', '看', '交'];

const LEADING_NOISE = /^(还有|另外|然后|而且|并且|同时|顺便|对了|我想|我要|我|还要|还得|得|要)/;

function splitClauses(text) {
  return String(text)
    .split(/[。;；!！?？\n\r，,、：:"“”]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function detectType(text) {
  const scores = Object.entries(TYPE_SIGNALS).map(([type, groups]) => {
    let score = 0;
    for (const [weight, keys] of groups) {
      for (const k of keys) if (text.includes(k)) score += weight;
    }
    return { type, score };
  });
  scores.sort((a, b) => b.score - a.score);
  return scores[0].score > 0 ? scores[0].type : '灵感';
}

function detectTags(text) {
  const tags = [];
  for (const [subject, keys] of SUBJECTS) {
    if (keys.some((k) => text.includes(k))) tags.push(subject);
  }
  const seen = new Set(tags);
  for (const c of splitClauses(text)) {
    if (tags.length >= 5) break;
    if (c.length < 2 || c.length > 6) continue;
    if (STOP.has(c) || seen.has(c)) continue;
    if (BAD_CHARS.test(c)) continue;
    if (TAG_BAN.test(c)) continue;
    if (/^\d+$/.test(c)) continue;
    seen.add(c);
    tags.push(c);
  }
  return tags.slice(0, 5);
}

function detectKnowledge(text) {
  for (const [point, keys] of KNOWLEDGE) {
    if (keys.some((k) => text.includes(k))) return point;
  }
  return '';
}

function detectTodos(text, type) {
  const strict = type === '素材'; // 素材类不硬凑待办
  const todos = [];
  for (const raw of splitClauses(text)) {
    if (raw.length < 3 || raw.length > 34) continue;
    const probe = raw.replace(/忘记|忘了|记不住|没想到/g, '');
    const hasAction = ACTIONS.some((a) => probe.includes(a));
    const hasPlan = /记得|明天|后天|下周|待办|要交|截止|之前/.test(probe);
    if (!(hasAction || hasPlan)) continue;
    if (strict && !hasPlan) continue;
    const clean = raw.replace(LEADING_NOISE, '').replace(/[的地得]$/, '').trim();
    if (clean.length < 3) continue;
    if (todos.some((t) => t.includes(clean) || clean.includes(t))) continue;
    todos.push(clean);
    if (todos.length >= 3) break;
  }
  return todos;
}

function detectEmotion(text) {
  if (/烦|崩|累|困|不想|头疼|救命|哭|又错|扣了/.test(text)) return '疲惫';
  if (/爽|终于|懂了|原来|有意思|好玩|牛|豁然/.test(text)) return '兴奋';
  if (/怕|慌|担心|来不及|完了|可怕/.test(text)) return '焦虑';
  return '平静';
}

function detectSchedule(text, scene) {
  if (/期末|月考|期中考|考前/.test(text)) return '考前一周回看';
  if (/明天|明早|明日/.test(text)) return '明早起床后看一眼';
  if (/课间|上课/.test(text)) return '今天放学前处理';
  if (/深夜|晚上|凌晨|半夜/.test(text)) return '明天早读时复盘';
  if (/周末/.test(text)) return '这个周末复盘';
  return scene ? `下次${scene}时回看` : '周末复盘一次';
}

function makeSummary(text, type) {
  const one = text.replace(/\s+/g, ' ').trim();
  const clipped = one.length > 34 ? one.slice(0, 34) + '…' : one;
  const prefix = { 错题: '错题：', 待办: '要做：', 素材: '素材：', 灵感: '想法：' }[type];
  return prefix + clipped;
}

export function fallbackAnalyze({ content, scene }) {
  const text = String(content || '');
  const type = detectType(text);
  return {
    type,
    tags: detectTags(text),
    summary: makeSummary(text, type),
    todos: detectTodos(text, type),
    knowledge_point: detectKnowledge(text),
    schedule_hint: detectSchedule(text, scene || ''),
    emotion: detectEmotion(text),
  };
}
