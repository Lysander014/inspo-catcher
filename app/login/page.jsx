'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { signIn, signOut, signUp } from '@/lib/store';
import { supabase, supabaseReady } from '@/lib/supabase';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState(null); // {kind, text}
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState(null);

  useEffect(() => {
    if (!supabaseReady) return;
    supabase.auth.getSession().then(({ data }) => setCurrent(data?.session?.user?.email ?? null));
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const fn = mode === 'signin' ? signIn : signUp;
      const r = await fn(email.trim(), password);
      if (!r.ok) {
        setMsg({ kind: 'error', text: r.error });
      } else if (r.needConfirm) {
        setMsg({ kind: 'ok', text: r.message });
      } else {
        const moved = r.sync?.synced ? `已把本机暂存的 ${r.sync.synced} 条同步到云端。` : '';
        setMsg({
          kind: 'ok',
          text: mode === 'signin' ? `登录成功，正在跳转…${moved}` : `注册成功，正在跳转…${moved}`,
        });
        setTimeout(() => router.push('/'), 800);
      }
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const doLogout = async () => {
    await signOut();
    setCurrent(null);
    setMsg({ kind: 'info', text: '已退出登录。' });
  };

  return (
    <div className="auth">
      <section className="hero" style={{ textAlign: 'center' }}>
        <h1>{supabaseReady ? '账号' : '账号（演示模式）'}</h1>
        <p>
          {supabaseReady
            ? '邮箱 + 密码，用来把你的灵感存在云上，换设备也能看到。'
            : '现在没接数据库，所以不用注册。先看下面的接入步骤。'}
        </p>
      </section>

      {!supabaseReady && (
        <>
          <div className="notice notice-warn">
            想变成真账号系统，只差两步（10 分钟）：
            <br />
            1. 去 supabase.com 新建项目，在 <b>SQL Editor</b> 里跑一遍
            <code>supabase/schema.sql</code>；
            <br />
            2. 把 <b>Project URL</b> 和 <b>anon key</b> 填进 <code>.env.local</code>，重启 <code>npm run dev</code>。
          </div>
          <div className="card" style={{ textAlign: 'center' }}>
            <Link className="btn btn-primary" href="/">
              先用演示模式记几条
            </Link>
          </div>
        </>
      )}

      {supabaseReady && current && (
        <div className="card">
          <p style={{ marginTop: 0 }}>
            当前登录：<b>{current}</b>
          </p>
          <div className="row-gap">
            <button className="btn btn-ghost" type="button" onClick={doLogout}>
              退出登录
            </button>
            <Link className="btn btn-primary" href="/">
              去记录
            </Link>
          </div>
        </div>
      )}

      {supabaseReady && !current && (
        <div className="card">
          <div className="scene-row" style={{ marginBottom: 16 }}>
            <button
              type="button"
              className={'chip' + (mode === 'signin' ? ' on' : '')}
              onClick={() => setMode('signin')}
            >
              登录
            </button>
            <button
              type="button"
              className={'chip' + (mode === 'signup' ? ' on' : '')}
              onClick={() => setMode('signup')}
            >
              注册
            </button>
          </div>

          {msg && <div className={'notice notice-' + msg.kind}>{msg.text}</div>}

          <form onSubmit={submit}>
            <div className="field">
              <label>邮箱</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
              />
            </div>
            <div className="field">
              <label>密码（至少 6 位）</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              />
            </div>
            <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: '100%' }}>
              {busy ? '处理中…' : mode === 'signin' ? '登录' : '注册新账号'}
            </button>
          </form>

          <p className="muted" style={{ marginBottom: 0, marginTop: 12 }}>
            注册后要去邮箱点确认链接才能登录（Supabase 默认开启邮箱验证）。懒得验证？在 Supabase
            控制台 Authentication → Providers → Email 里关掉 “Confirm email”。
          </p>
        </div>
      )}
    </div>
  );
}
