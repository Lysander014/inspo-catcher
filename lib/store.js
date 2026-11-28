'use client';

import { supabase, supabaseReady } from './supabase';

const DEMO_KEY = 'inspo_catcher_items_v1';

/* ---------------- 演示模式（浏览器本地存储） ---------------- */

function readDemo() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DEMO_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function writeDemo(items) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(DEMO_KEY, JSON.stringify(items.slice(0, 500)));
}

/* ---------------- 对外统一接口 ---------------- */

export async function getCurrentUser() {
  if (!supabaseReady) return { demo: true, id: 'demo', email: '演示模式' };
  const { data } = await supabase.auth.getUser();
  return data?.user ? { demo: false, id: data.user.id, email: data.user.email } : null;
}

export async function signUp(email, password) {
  if (!supabaseReady) return { ok: false, error: '当前是演示模式，没接数据库，不需要注册。' };
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) return { ok: false, error: error.message };
  // Supabase 默认开启邮箱验证：此时 session 为空
  if (!data.session) {
    return { ok: true, needConfirm: true, message: '注册成功，去邮箱点确认链接，然后回来登录。' };
  }
  return { ok: true, user: data.user };
}

export async function signIn(email, password) {
  if (!supabaseReady) return { ok: false, error: '当前是演示模式，没接数据库，不需要登录。' };
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, error: error.message };
  return { ok: true, user: data.user };
}

export async function signOut() {
  if (!supabaseReady) return;
  await supabase.auth.signOut();
}

export async function listItems() {
  if (!supabaseReady) {
    return readDemo().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  }
  const { data, error } = await supabase
    .from('inspirations')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) throw new Error(error.message);
  return data || [];
}

export async function addItem({ content, scene, aiResult, tags }) {
  const row = {
    content,
    scene: scene || null,
    ai_result: aiResult,
    tags: Array.isArray(tags) ? tags : [],
  };

  if (!supabaseReady) {
    const item = {
      ...row,
      id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      created_at: new Date().toISOString(),
      user_id: 'demo',
    };
    const items = readDemo();
    items.unshift(item);
    writeDemo(items);
    return item;
  }

  const { data, error } = await supabase.from('inspirations').insert(row).select().single();
  if (error) throw new Error(error.message);
  return data;
}

/** 更新某条的 ai_result（合并后的完整对象）——「回看过了」「明天再说」都用它 */
export async function updateItemAI(id, aiResult) {
  if (!supabaseReady) {
    const items = readDemo();
    const i = items.findIndex((x) => String(x.id) === String(id));
    if (i < 0) throw new Error('这条在本地存储里找不到了');
    items[i] = { ...items[i], ai_result: aiResult };
    writeDemo(items);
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
  if (!supabaseReady) {
    writeDemo(readDemo().filter((x) => String(x.id) !== String(id)));
    return true;
  }
  const { error } = await supabase.from('inspirations').delete().eq('id', id);
  if (error) throw new Error(error.message);
  return true;
}

export async function clearDemo() {
  if (typeof window !== 'undefined') window.localStorage.removeItem(DEMO_KEY);
}

export { supabaseReady };
