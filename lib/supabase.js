import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/**
 * supabaseReady：
 *  - true  → 真账号系统 + 云端数据库（聊天里说的"真实可用"模式）
 *  - false → 演示模式，数据存在浏览器 localStorage
 *
 * 这个变量在构建时就被写死了，所以换了 .env.local 必须重启 npm run dev。
 */
export const supabaseReady = Boolean(url && anonKey && url.startsWith('http'));

export const supabase = supabaseReady
  ? createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
