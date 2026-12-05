'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { deleteItem, listItems, updateItemAI } from '@/lib/store';
import ZoomableImage from '@/components/ZoomableImage';
import { supabaseReady } from '@/lib/supabase';

const TYPES = ['全部', '灵感', '错题', '待办', '素材'];

function parseAI(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function fmtTime(iso) {
  try {
    const d = new Date(iso);
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    return sameDay
      ? '今天 ' + d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
      : d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  } catch {
    return '';
  }
}

export default function HistoryPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [type, setType] = useState('全部');
  const [focusId, setFocusId] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await listItems();
      setItems(rows);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return items.filter((it) => {
      const ai = parseAI(it.ai_result);
      if (type !== '全部' && ai.type !== type) return false;
      if (!kw) return true;
      const hay = [it.content, ai.summary, (ai.tags || []).join(' '), ai.knowledge_point || '']
        .join(' ')
        .toLowerCase();
      return hay.includes(kw);
    });
  }, [items, q, type]);

  useEffect(() => {
    if (!focusId || loading) return;
    const el = document.getElementById('item-' + focusId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focusId, loading, filtered.length]);

  const remove = async (id) => {
    if (!window.confirm('删掉这一条？删了找不回来。')) return;
    try {
      await deleteItem(id);
      setItems((prev) => prev.filter((x) => String(x.id) !== String(id)));
    } catch (e) {
      setError(e.message);
    }
  };

  // 从回看页点「已经回看过」跳过来：#item-<id> 定位到那一条
  useEffect(() => {
    const pick = () => {
      const m = (window.location.hash || '').match(/^#item-(.+)$/);
      setFocusId(m ? decodeURIComponent(m[1]) : '');
    };
    pick();
    window.addEventListener('hashchange', pick);
    return () => window.removeEventListener('hashchange', pick);
  }, []);

  /** 取消「看过了」：把 reviewedAt 摘掉，它就回到回看队列里 */
  const undoReviewed = async (it) => {
    const ai = parseAI(it.ai_result);
    const next = { ...ai };
    delete next.reviewedAt;
    try {
      await updateItemAI(it.id, next);
      setItems((prev) =>
        prev.map((x) => (String(x.id) === String(it.id) ? { ...x, ai_result: next } : x)),
      );
    } catch (e) {
      setError('撤回失败：' + e.message);
    }
  };

  const exportMd = () => {
    const lines = ['# 灵感捕手 · 导出', '', `导出时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`, ''];
    for (const it of filtered) {
      const ai = parseAI(it.ai_result);
      lines.push(`## [${ai.type || '灵感'}] ${ai.summary || ''}`);
      lines.push('');
      lines.push(`- 时间：${it.created_at || ''}`);
      if (it.scene) lines.push(`- 场景：${it.scene}`);
      if (ai.tags?.length) lines.push(`- 标签：${ai.tags.map((t) => '#' + t).join(' ')}`);
      if (ai.knowledge_point) lines.push(`- 知识点：${ai.knowledge_point}`);
      if (ai.todos?.length) {
        lines.push('- 待办：');
        ai.todos.forEach((t) => lines.push(`    - [ ] ${t}`));
      }
      if (ai.schedule_hint) lines.push(`- 回看：${ai.schedule_hint}`);
      lines.push('');
      lines.push('> ' + String(it.content || '').replace(/\n/g, '\n> '));
      lines.push('');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `灵感捕手-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <section className="hero">
        <h1>灵感库</h1>
        <p>
          你记过的每一条都在这里，按类型筛、按关键词搜。
          {supabaseReady ? ' 登录状态下只显示你自己的内容（数据库行级安全）。' : ' 演示模式下只在本浏览器可见。'}
        </p>
      </section>

      <div className="toolbar">
        {TYPES.map((t) => (
          <button
            key={t}
            type="button"
            className={'chip' + (type === t ? ' on' : '')}
            onClick={() => setType(t)}
          >
            {t}
          </button>
        ))}
        <input
          className="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜内容、标签、知识点…"
        />
        <button className="btn btn-ghost btn-small" type="button" onClick={exportMd} disabled={!filtered.length}>
          导出 MD
        </button>
        <button className="btn btn-ghost btn-small" type="button" onClick={load}>
          刷新
        </button>
      </div>

      {error && <div className="notice notice-error">{error}</div>}

      {loading && <p className="muted">读取中…</p>}

      {!loading && !error && filtered.length === 0 && (
        <div className="card">
          <p className="empty" style={{ margin: 0 }}>
            这里还是空的。
            <Link href="/" style={{ color: 'var(--accent)' }}>
              去记第一条 ▸
            </Link>
          </p>
        </div>
      )}

      {filtered.map((it) => {
        const ai = parseAI(it.ai_result);
        const focused = focusId && String(it.id) === String(focusId);
        return (
          <article
            className={'item' + (focused ? ' item-focus' : '') + (ai.reviewedAt ? ' item-reviewed' : '')}
            key={it.id}
            id={'item-' + it.id}
          >
            <div className="item-head">
              <span className={'type-badge t-' + (ai.type || '灵感')}>{ai.type || '灵感'}</span>
              <span className="item-time">{fmtTime(it.created_at)}</span>
              {it.scene && <span className="tag">{it.scene}</span>}
              {ai.reviewedAt && <span className="due-chip due-ok">已回看</span>}
              <span className="item-actions">
                {ai.reviewedAt && (
                  <button className="link-quiet" type="button" onClick={() => undoReviewed(it)}>
                    取消看过
                  </button>
                )}
                <button className="link-danger" type="button" onClick={() => remove(it.id)}>
                  删除
                </button>
              </span>
            </div>

            <p className="item-body">{ai.summary || String(it.content || '').slice(0, 60)}</p>

            {ai.image?.dataUrl && <ZoomableImage image={ai.image} />}

            {ai.tags?.length > 0 && (
              <div className="tags" style={{ marginBottom: 8 }}>
                {ai.tags.map((t, i) => (
                  <span className="tag" key={i}>
                    #{t}
                  </span>
                ))}
              </div>
            )}

            {ai.todos?.length > 0 && (
              <div className="block block-todo item-meta">
                <div className="block-label">待办</div>
                <ul className="todo-list">
                  {ai.todos.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
            )}

            {ai.knowledge_point && (
              <div className="block block-kp item-meta" style={{ marginTop: 8 }}>
                <div className="block-label">知识点</div>
                <div className="block-body">{ai.knowledge_point}</div>
              </div>
            )}

            {ai.ocr && (
              <div className="block block-ocr item-meta" style={{ marginTop: 8 }}>
                <div className="block-label">图片里读到的</div>
                <div className="block-body ocr-body">{ai.ocr}</div>
              </div>
            )}

            <details className="item-raw" style={{ cursor: 'pointer' }} open={focused}>
              <summary style={{ color: 'var(--ink-mute)', fontSize: 12.5 }}>原始内容</summary>
              <div style={{ marginTop: 5 }}>{it.content}</div>
            </details>
          </article>
        );
      })}
    </>
  );
}
