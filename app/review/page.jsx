'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { listItems, updateItemAI } from '@/lib/store';
import ZoomableImage from '@/components/ZoomableImage';
import { buildBuckets, describeDue, dueAtOf, parseAI, tomorrowEvening } from '@/lib/review';

function fmtTime(iso) {
  try {
    return new Date(iso).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return '';
  }
}

function ReviewCard({ item, lateDays, onDone, onSnooze, busy }) {
  const ai = parseAI(item.ai_result);
  const due = dueAtOf(item);

  return (
    <article className={'item' + (lateDays > 0 ? ' item-late' : '')}>
      <div className="item-head">
        <span className={'type-badge t-' + (ai.type || '灵感')}>{ai.type || '灵感'}</span>
        <span className={'due-chip' + (lateDays > 0 ? ' due-late' : '')}>{describeDue(due)}</span>
        <span className="item-time">{fmtTime(item.created_at)} 记的</span>
        {item.scene && <span className="tag">{item.scene}</span>}
      </div>

      <p className="item-body">{ai.summary || String(item.content || '').slice(0, 60)}</p>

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
          <div className="block-label">当时定下的待办</div>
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

      <details className="item-raw">
        <summary>回到原始内容</summary>
        <div className="raw-body">{item.content}</div>
        {ai.ocr && <div className="raw-body ocr-body">图片里读到的：{ai.ocr}</div>}
      </details>

      <div className="review-actions">
        <button className="btn btn-primary btn-small" type="button" onClick={() => onDone(item)} disabled={busy}>
          ✓ 看过了
        </button>
        <button className="btn btn-ghost btn-small" type="button" onClick={() => onSnooze(item)} disabled={busy}>
          明天再说
        </button>
        {ai.schedule_hint && <span className="review-why">当初写的是「{ai.schedule_hint}」</span>}
      </div>
    </article>
  );
}

export default function ReviewPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setItems(await listItems());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const buckets = useMemo(() => buildBuckets(items), [items]);
  const todoCount = buckets.overdue.length + buckets.today.length;
  const todayStart = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);
  const lateDaysOf = (item) => {
    const due = dueAtOf(item);
    if (!due) return 0;
    const d = new Date(due);
    d.setHours(0, 0, 0, 0);
    return Math.round((todayStart - d) / 86400000);
  };

  const patchAI = async (item, partial, optimistic) => {
    const ai = { ...parseAI(item.ai_result), ...partial };
    const before = items;
    setItems((prev) =>
      prev.map((x) => (String(x.id) === String(item.id) ? { ...x, ai_result: ai } : x)),
    );
    setBusy(true);
    setError('');
    try {
      await updateItemAI(item.id, ai);
    } catch (e) {
      setItems(before); // 写失败就回到原样，别让人以为记录已经改好了
      setError('保存失败：' + e.message);
    } finally {
      setBusy(false);
    }
    return optimistic;
  };

  const markDone = (item) => patchAI(item, { reviewedAt: new Date().toISOString() });

  const snooze = (item) => patchAI(item, { snoozedUntil: tomorrowEvening().toISOString() });

  /** 取消「看过了」：摘掉 reviewedAt，这条就回到队列里 */
  const undoDone = async (item) => {
    const ai = { ...parseAI(item.ai_result) };
    delete ai.reviewedAt;
    setItems((prev) =>
      prev.map((x) => (String(x.id) === String(item.id) ? { ...x, ai_result: ai } : x)),
    );
    setBusy(true);
    setError('');
    try {
      await updateItemAI(item.id, ai);
    } catch (e) {
      setError('撤回失败：' + e.message);
      load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="hero">
        <h1>今天该回看</h1>
        <p>
          记下来的东西不会自己变有用 —— 得在对的时候再出现一次。这里按你自己写下的
          <b> 建议回看时间 </b>
          排好了队：逾期的排最前，看完点「看过了」，不想看就推到明天。
        </p>
      </section>

      {error && <div className="notice notice-error">{error}</div>}

      {loading && <p className="muted">读取中…</p>}

      {!loading && (
        <div className="review-stats">
          <span className={buckets.overdue.length ? 'stat stat-warn' : 'stat'}>逾期 {buckets.overdue.length}</span>
          <span className="stat">今天 {buckets.today.length}</span>
          <span className="stat">三天内 {buckets.soon.length}</span>
          <span className="stat stat-mute">已回看 {buckets.reviewed.length}</span>
          <span className="spacer" />
          <button className="btn btn-ghost btn-small" type="button" onClick={load} disabled={busy}>
            刷新
          </button>
        </div>
      )}

      {!loading && todoCount === 0 && (
        <div className="card">
          <p className="empty" style={{ margin: 0 }}>
            {buckets.soon.length + buckets.later.length > 0
              ? '今天没有到期的 —— 下面这些还没到点，想提前看可以直接点「✓ 看过了」。'
              : '还没有任何记录，去记第一条吧。'}
            <Link href="/" style={{ color: 'var(--accent)' }}>
              {' '}
              去记录 ▸
            </Link>
          </p>
          {buckets.soon.length > 0 && (
            <p className="muted" style={{ marginBottom: 0 }}>
              接下来三天还有 {buckets.soon.length} 条会到期，明天再来。
            </p>
          )}
        </div>
      )}

      {buckets.overdue.length > 0 && (
        <>
          <h2 className="section-title">逾期没看的 · {buckets.overdue.length}</h2>
          {buckets.overdue.map((it) => (
            <ReviewCard
              key={it.id}
              item={it}
              lateDays={lateDaysOf(it)}
              onDone={markDone}
              onSnooze={snooze}
              busy={busy}
            />
          ))}
        </>
      )}

      {buckets.today.length > 0 && (
        <>
          <h2 className="section-title">今天到期 · {buckets.today.length}</h2>
          {buckets.today.map((it) => (
            <ReviewCard
              key={it.id}
              item={it}
              lateDays={0}
              onDone={markDone}
              onSnooze={snooze}
              busy={busy}
            />
          ))}
        </>
      )}

      {buckets.soon.length > 0 && (
        <details className="fold" open={todoCount === 0}>
          <summary>
            接下来三天还会到期 · {buckets.soon.length} 条
            {todoCount === 0 ? '（今天没有了，想提前看就点卡片上的按钮）' : ''}
          </summary>
          {buckets.soon.map((it) => (
            <ReviewCard
              key={it.id}
              item={it}
              lateDays={0}
              onDone={markDone}
              onSnooze={snooze}
              busy={busy}
            />
          ))}
        </details>
      )}

      {buckets.later.length > 0 && (
        <details className="fold">
          <summary>更远的 · {buckets.later.length} 条（到时自己会浮上来）</summary>
          {buckets.later.map((it) => (
            <div className="later-row" key={it.id}>
              <span className={'type-badge t-' + (parseAI(it.ai_result).type || '灵感')}>
                {parseAI(it.ai_result).type || '灵感'}
              </span>
              <span className="later-text">{parseAI(it.ai_result).summary || String(it.content || '').slice(0, 40)}</span>
              <span className="due-chip">{describeDue(dueAtOf(it))}</span>
            </div>
          ))}
        </details>
      )}

      {buckets.reviewed.length > 0 && (
        <details className="fold">
          <summary>已经回看过的 · {buckets.reviewed.length} 条（点标题去灵感库看原文，或点「取消看过」放回队列）</summary>
          {buckets.reviewed.slice(0, 30).map((it) => {
            const ai = parseAI(it.ai_result);
            return (
              <div className="later-row" key={it.id}>
                <span className={'type-badge t-' + (ai.type || '灵感')}>{ai.type || '灵感'}</span>
                <Link
                  className="later-text later-link"
                  href={`/history#item-${encodeURIComponent(String(it.id))}`}
                  title="去灵感库看这一条"
                >
                  {ai.summary || String(it.content || '').slice(0, 40)}
                </Link>
                <span className="due-chip due-ok">✓ {fmtTime(ai.reviewedAt)}</span>
                <button className="link-quiet" type="button" onClick={() => undoDone(it)} disabled={busy}>
                  取消看过
                </button>
              </div>
            );
          })}
        </details>
      )}
    </>
  );
}
