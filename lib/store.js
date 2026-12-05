'use client';

import { supabase, supabaseReady } from './supabase';

const DEMO_KEY = 'inspo_catcher_items_v1';

/* ------------------------------------------------------------------
   存储策略（V1.2.1）：本机先落地，云端做同步
   - 任何情况下写记录都先进 localStorage（id 前缀 local-）
   - 有登录态就顺手写云端，成功后把本地那条删掉（传完了）
   - 云端失败也不丢：留在本机，下次登录/刷新时自动补传
   - 读的时候把「云端 + 本机未同步」合并，界面上不会出现记录消失
   这样「没登录就不能用」这个坑就不存在了。
----------------------------------------------------------------- */

function readLocal() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DEMO_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

const MAX_ITEMS = 500; // 本机最多留这么多条
const MAX_IMAGES = 50; // 只给最近 50 条留图，更早的只留文字（localStorage 只有 5MB）

/** 摘掉某条的图，其它字段原样保留 */
function withoutImage(item) {
  const ai = item?.ai_result;
  if (!ai || typeof ai !== 'object' || !ai.image) return item;
  const next = { ...ai };
  delete next.image;
  return { ...item, ai_result: next };
}

function hasImage(item) {
  return Boolean(item?.ai_result?.image?.dataUrl);
}

/** 写之前先瘦身：超出条数上限的丢掉，第 50 条以后的图摘掉 */
function prepareForWrite(items) {
  const kept = items.slice(0, MAX_ITEMS);
  let withImg = 0;
  return kept.map((it) => {
    if (!hasImage(it)) return it;
    withImg += 1;
    return withImg > MAX_IMAGES ? withoutImage(it) : it;
  });
}

/** 配额不够时的退让顺序：扒掉所有图 → 只留最近 50 条 → 只留最近 10 条 → 清空 */
function shrink(prepared, step) {
  if (step === 1) return prepared.map(withoutImage);
  if (step === 2) return prepared.slice(0, 50).map(withoutImage);
  if (step === 3) return prepared.slice(0, 10).map(withoutImage);
  return [];
}

function writeLocal(items) {
  if (typeof window === 'undefined') return;
  let prepared = prepareForWrite(items);
  for (let step = 0; step <= 4; step += 1) {
    try {
      window.localStorage.setItem(DEMO_KEY, JSON.stringify(prepared));
      return;
    } catch {
      prepared = shrink(prepared, step + 1); // 图太大就先把图扔掉，别让整条记录写不进去
    }
  }
}

function sortDesc(items) {
  return [...items].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
}

function isLocalId(id) {
  const s = String(id ?? '');
  return s.startsWith('local-') || s.startsWith('demo-');
}

async function currentSession() {
  if (!supabaseReady) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session || null;
  } catch {
    return null;
  }
}

/** 本机还有几条没传上去 */
export function countLocalPending() {
  return readLocal().length;
}

/* ---------------- 账号 ---------------- */

export async function getCurrentUser() {
  if (!supabaseReady) return { demo: true, id: 'demo', email: '演示模式' };
  const session = await currentSession();
  return session?.user ? { demo: false, id: session.user.id, email: session.user.email } : null;
}

export async function signUp(email, password) {
  if (!supabaseReady) return { ok: false, error: '当前是演示模式，没接数据库，不需要注册。' };
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) return { ok: false, error: error.message };
  // Supabase 默认开启邮箱验证：此时 session 为空
  if (!data.session) {
    return { ok: true, needConfirm: true, message: '注册成功，去邮箱点确认链接，然后回来登录。' };
  }
  await syncLocalToCloud();
  return { ok: true, user: data.user };
}

export async function signIn(email, password) {
  if (!supabaseReady) return { ok: false, error: '当前是演示模式，没接数据库，不需要登录。' };
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, error: error.message };
  const sync = await syncLocalToCloud(); // 登录这一刻把本机暂存的记录搬上去
  return { ok: true, user: data.user, sync };
}

export async function signOut() {
  if (!supabaseReady) return;
  await supabase.auth.signOut();
}

/* ---------------- 记录读写 ---------------- */

export async function listItems() {
  const local = readLocal();
  if (!supabaseReady) return sortDesc(local);

  const session = await currentSession();
  if (!session) return sortDesc(local); // 没登录：本机记录照常能看能用

  const { data, error } = await supabase
    .from('inspirations')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) throw new Error(error.message);

  // 云端 + 还没传上去的本机记录合并
  const localIds = new Set((data || []).map((r) => String(r.id)));
  const pending = local.filter((x) => !localIds.has(String(x.id)));
  return sortDesc([...pending, ...(data || [])]);
}

export async function addItem({ content, scene, aiResult, tags }) {
  const row = {
    content,
    scene: scene || null,
    ai_result: aiResult,
    tags: Array.isArray(tags) ? tags : [],
  };

  const localItem = {
    ...row,
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    created_at: new Date().toISOString(),
    user_id: 'local',
  };
  const items = readLocal();
  items.unshift(localItem);
  writeLocal(items);

  if (!supabaseReady) return localItem;

  const session = await currentSession();
  if (!session) return { ...localItem, pending: true };

  try {
    const { data, error } = await supabase
      .from('inspirations')
      .insert({ ...row, created_at: localItem.created_at })
      .select()
      .single();
    if (error) throw new Error(error.message);
    writeLocal(readLocal().filter((x) => String(x.id) !== String(localItem.id)));
    return data;
  } catch {
    // 云端没写成功：本机那份留着，之后 syncLocalToCloud 会补
    return { ...localItem, pending: true };
  }
}

/** 更新某条的 ai_result（合并后的完整对象）——「回看过了」「明天再说」都用它 */
export async function updateItemAI(id, aiResult) {
  if (isLocalId(id) || !supabaseReady) {
    const items = readLocal();
    const i = items.findIndex((x) => String(x.id) === String(id));
    if (i < 0) throw new Error('这条在本机存储里找不到了');
    items[i] = { ...items[i], ai_result: aiResult };
    writeLocal(items);
    return items[i];
  }
  const { data, error } = await supabase
    .from('inspirations')
    .update({ ai_result: aiResult })
    .eq('id', id)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function deleteItem(id) {
  if (isLocalId(id) || !supabaseReady) {
    writeLocal(readLocal().filter((x) => String(x.id) !== String(id)));
    return true;
  }
  const { error } = await supabase.from('inspirations').delete().eq('id', id);
  if (error) throw new Error(error.message);
  return true;
}

/** 把本机没传上去的记录逐条搬进云端；成功一条就删一条 */
export async function syncLocalToCloud() {
  if (!supabaseReady) return { synced: 0, failed: 0, skipped: true };
  const session = await currentSession();
  if (!session) return { synced: 0, failed: 0, skipped: true };

  const pending = readLocal();
  if (!pending.length) return { synced: 0, failed: 0 };

  let synced = 0;
  let failed = 0;
  for (const it of pending) {
    try {
      const { error } = await supabase.from('inspirations').insert({
        content: it.content,
        scene: it.scene || null,
        ai_result: it.ai_result || {},
        tags: Array.isArray(it.tags) ? it.tags : [],
        created_at: it.created_at || new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      writeLocal(readLocal().filter((x) => String(x.id) !== String(it.id)));
      synced += 1;
    } catch {
      failed += 1;
    }
  }
  return { synced, failed };
}

export function clearDemo() {
  if (typeof window !== 'undefined') window.localStorage.removeItem(DEMO_KEY);
}

export { supabaseReady };
