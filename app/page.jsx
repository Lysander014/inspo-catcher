'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { addItem, getCurrentUser } from '@/lib/store';
import { supabaseReady } from '@/lib/supabase';

const SCENES = ['课间', '自习', '深夜'];

const SAMPLES = [
  '数学又错在二次函数求最值，第三题顶点都算对了，最后一步忘记讨论开口方向，扣了 4 分，明天得把这类题整理成模板。',
  '刚看到一个说法：人的记忆力不是硬盘，是重建。所以我每次回忆其实都在改写它，难怪我记错的事越来越笃定。这个可以写进作文里当开头。',
  '明天英语要默写第三单元单词，还有物理实验报告没交，另外问一下老师动量那块到底怎么判断方向。',
];

function fmtTime(iso) {
  try {
    return new Date(iso).toLocaleString('zh-CN', { hour12: false });
  } catch {
    return '';
  }
}

export default function HomePage() {
  const [text, setText] = useState('');
  const [scene, setScene] = useState('课间');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [source, setSource] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [user, setUser] = useState(undefined);
  const [sampleIdx, setSampleIdx] = useState(0);
  const [savedAt, setSavedAt] = useState('');

  useEffect(() => {
    let alive = true;
    getCurrentUser()
      .then((u) => alive && setUser(u))
      .catch(() => alive && setUser(null));
    return () => {
      alive = false;
    };
  }, []);

  const useSample = () => {
    setText(SAMPLES[sampleIdx % SAMPLES.length]);
    setSampleIdx((i) => i + 1);
    setError('');
  };

  const submit = useCallback(async () => {
    const content = text.trim();
    if (!content || loading) return;

    setLoading(true);
    setError('');
    setResult(null);
    setNote('');
    setSavedAt('');

    try {
      const res = await fetch('/api/ai-process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, scene }),
      });
      const payload = await res.json();

      if (!res.ok || !payload.ok) {
        setError(payload?.error || `整理失败（HTTP ${res.status}）`);
        return;
      }

      setResult(payload.data);
      setSource(payload.source === 'ai' ? 'AI 模型' : '本地规则引擎');
      setNote(payload.fallbackReason ? 'AI 接口没连上，已自动切到本地规则，结果照样可用。' : '');

      // 立刻入库：登录了就进数据库，没登录/演示模式就进浏览器本地
      const me = supabaseReady ? await getCurrentUser() : { demo: true, id: 'demo' };
      setUser(me);
      if (!me) {
        setNote('整理好了，但还没登录，这条没有保存。');
        return;
      }
      try {
        const saved = await addItem({
          content,
          scene,
          aiResult: payload.data,
          tags: payload.data.tags,
        });
        setSavedAt(saved?.created_at || new Date().toISOString());
      } catch (e) {
        setNote('整理成功，但保存失败：' + e.message);
      }
    } catch (e) {
      setError('网络出错了：' + e.message);
    } finally {
      setLoading(false);
    }
  }, [text, scene, loading, user]);

  const onKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') submit();
  };

  const reset = () => {
    setText('');
    setResult(null);
    setNote('');
    setError('');
    setSavedAt('');
    setSource('');
  };

  return (
    <>
      <section className="hero">
        <h1>把一闪而过，变成能用的东西</h1>
        <p>
          课间的半句话、晚自习卡住的题、半夜冒出来的念头 —— 扔进来，它替你分出
          <b> 类型、标签、待办、知识点、什么时候再看 </b>，然后存进你自己的灵感库。
        </p>
      </section>

      {!supabaseReady && (
        <div className="notice notice-warn">
          现在是<b>演示模式</b>：没配数据库，数据存在这台电脑的浏览器里（换浏览器就看不到）。
          功能全都能用，等你在 <code>.env.local</code> 里填上 Supabase 的两个值，重启一次，就会自动变成真账号系统。
        </div>
      )}

      {supabaseReady && user === null && (
        <div className="notice notice-info">
          还没登录。整理可以随便用，但要保存进灵感库得先{' '}
          <Link href="/login" style={{ textDecoration: 'underline' }}>
            注册 / 登录
          </Link>
          。
        </div>
      )}

      <div className="card">
        <h2 className="card-title">01 · 当时是什么场景</h2>
        <div className="scene-row">
          {SCENES.map((s) => (
            <button
              key={s}
              className={'chip' + (scene === s ? ' on' : '')}
              onClick={() => setScene(s)}
              type="button"
            >
              {s}
            </button>
          ))}
        </div>

        <h2 className="card-title">02 · 原样写下来，不用整理</h2>
        <textarea
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="例：数学又错在二次函数求最值，顶点算对了但忘记讨论开口方向……"
          maxLength={2000}
        />

        <div className="input-foot">
          <span className="counter">{text.length} / 2000</span>
          <button className="btn btn-ghost btn-small" type="button" onClick={useSample}>
            塞个示例
          </button>
          <span className="spacer" />
          {text && (
            <button className="btn btn-ghost btn-small" type="button" onClick={reset}>
              清空
            </button>
          )}
          <button className="btn btn-primary" type="button" onClick={submit} disabled={!text.trim() || loading}>
            {loading ? '整理中…' : 'AI 整理 ▸'}
          </button>
        </div>
        <p className="muted" style={{ marginTop: 8 }}>
          快捷键：Ctrl / ⌘ + Enter 直接提交
        </p>
      </div>

      {error && <div className="notice notice-error" style={{ marginTop: 16 }}>{error}</div>}

      {result && (
        <div className="card result" style={{ marginTop: 16 }}>
          <div className="result-head">
            <span className={'type-badge t-' + result.type}>{result.type}</span>
            <span className="source-note">由 {source} 整理</span>
            {savedAt && <span className="source-note">· 已存入灵感库（{fmtTime(savedAt)}）</span>}
            <span className="spacer" />
            {savedAt && (
              <Link className="btn btn-ghost btn-small" href="/history">
                去灵感库看
              </Link>
            )}
            {!savedAt && supabaseReady && !user && (
              <Link className="btn btn-ghost btn-small" href="/login">
                登录后保存
              </Link>
            )}
          </div>

          <p className="summary">{result.summary}</p>

          {result.tags?.length > 0 && (
            <div className="tags">
              {result.tags.map((t, i) => (
                <span className="tag" key={i}>
                  #{t}
                </span>
              ))}
            </div>
          )}

          <div className="blocks">
            {result.todos?.length > 0 && (
              <div className="block block-todo">
                <div className="block-label">接下来要做</div>
                <ul className="todo-list">
                  {result.todos.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
            )}

            {result.knowledge_point && (
              <div className="block block-kp">
                <div className="block-label">关联知识点</div>
                <div className="block-body">{result.knowledge_point}</div>
              </div>
            )}

            {result.schedule_hint && (
              <div className="block block-when">
                <div className="block-label">建议回看时间</div>
                <div className="block-body">
                  {result.schedule_hint}
                  {result.emotion ? ` · 当时状态：${result.emotion}` : ''}
                </div>
              </div>
            )}
          </div>

          {note && (
            <div className="notice notice-warn" style={{ marginTop: 14, marginBottom: 0 }}>
              {note}
            </div>
          )}
        </div>
      )}
    </>
  );
}
