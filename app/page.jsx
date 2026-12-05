'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { addItem, getCurrentUser, listItems, syncLocalToCloud } from '@/lib/store';
import { countDueToday } from '@/lib/review';
import { supabaseReady } from '@/lib/supabase';

const SCENES = ['课间', '自习', '深夜'];

const SAMPLES = [
  '数学又错在二次函数求最值，第三题顶点都算对了，最后一步忘记讨论开口方向，扣了 4 分，明天得把这类题整理成模板。',
  '刚看到一个说法：人的记忆力不是硬盘，是重建。所以我每次回忆其实都在改写它，难怪我记错的事越来越笃定。这个可以写进作文里当开头。',
  '明天英语要默写第三单元单词，还有物理实验报告没交，另外问一下老师动量那块到底怎么判断方向。',
];

const MAX_EDGE = 1400; // 给模型看的图：长边 1400，够看清题目、上传也快
const STORE_EDGE = 1000; // 存进灵感库的图：长边 1000、质量 0.75，逐条约 60~120KB

function fmtTime(iso) {
  try {
    return new Date(iso).toLocaleString('zh-CN', { hour12: false });
  } catch {
    return '';
  }
}

/** 同一个 bitmap 编两张：big 给模型识别，small 存进灵感库（图要能一直看得见） */
function encode(bitmap, maxEdge, quality) {
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // 透明 PNG 转 JPEG 会变黑，先铺白
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return { dataUrl, w, h, bytes: Math.round((dataUrl.length * 3) / 4) };
}

async function compressImage(file) {
  if (!file || !file.type?.startsWith('image/')) throw new Error('这不是图片文件');
  const bitmap = await createImageBitmap(file);
  try {
    const big = encode(bitmap, MAX_EDGE, 0.82);
    const store = encode(bitmap, STORE_EDGE, 0.75);
    return { ...big, store };
  } finally {
    bitmap.close?.();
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
  const [image, setImage] = useState(null); // {dataUrl, w, h, bytes}
  const [imgBusy, setImgBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dueCount, setDueCount] = useState(0);
  const fileRef = useRef(null);

  // 首页顶部那条「今天有 N 条等你回看」的横幅
  const refreshDue = useCallback(() => {
    listItems()
      .then((rows) => setDueCount(countDueToday(rows)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      // 先补传本机暂存的记录，再数今天到期数——顺序反了会少算
      const r = await syncLocalToCloud().catch(() => null);
      if (!alive) return;
      if (r?.synced) setNote(`已把本机暂存的 ${r.synced} 条同步到云端。`);
      refreshDue();
    })();
    return () => {
      alive = false;
    };
  }, [refreshDue]);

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

  const loadImage = useCallback(async (file) => {
    if (!file) return;
    setImgBusy(true);
    setError('');
    try {
      const img = await compressImage(file);
      setImage(img);
    } catch (e) {
      setError('图片读不了：' + e.message);
    } finally {
      setImgBusy(false);
    }
  }, []);

  const onPaste = (e) => {
    const items = e.clipboardData?.items || [];
    for (const it of items) {
      if (it.type?.startsWith('image/')) {
        const f = it.getAsFile();
        if (f) {
          e.preventDefault();
          loadImage(f);
          return;
        }
      }
    }
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer?.files?.[0];
    if (f) loadImage(f);
  };

  const submit = useCallback(async () => {
    const content = text.trim();
    if ((!content && !image) || loading) return;

    setLoading(true);
    setError('');
    setResult(null);
    setNote('');
    setSavedAt('');

    try {
      const res = await fetch('/api/ai-process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, scene, image: image?.dataUrl || '' }),
      });
      const payload = await res.json();

      if (!res.ok || !payload.ok) {
        setError(payload?.error || `整理失败（HTTP ${res.status}）`);
        return;
      }

      // 图片跟着记录一起存进 ai_result.image（不加数据库列），灵感库/回看页才看得见图
      const storeImage = image?.store
        ? {
            dataUrl: image.store.dataUrl,
            w: image.store.w,
            h: image.store.h,
            bytes: image.store.bytes,
          }
        : null;
      const aiResult = storeImage ? { ...payload.data, image: storeImage } : payload.data;

      setResult(aiResult);
      const modeText =
        payload.mode === 'vision'
          ? `视觉模型（${payload.model || 'GLM-4V'}）读图`
          : payload.source === 'ai'
            ? 'AI 模型'
            : '本地规则引擎';
      setSource(modeText);
      setNote(payload.fallbackReason ? `注意：${payload.fallbackReason}` : '');

      // 立刻落地：登录了就同时进数据库，没登录就先存在这台机器的浏览器里
      const me = supabaseReady ? await getCurrentUser() : { demo: true, id: 'demo' };
      setUser(me);
      try {
        const saved = await addItem({
          content: content || `［图片］${payload.data.ocr || ''}`.slice(0, 2000),
          scene,
          aiResult,
          tags: payload.data.tags,
        });
        setSavedAt(saved?.created_at || new Date().toISOString());
        if (saved?.pending) {
          setNote('已存到这台电脑上（还没登录，登录后会自动同步到云端）。');
        }
        refreshDue();
      } catch (e) {
        setNote('整理成功，但保存失败：' + e.message);
      }
    } catch (e) {
      setError('网络出错了：' + e.message);
    } finally {
      setLoading(false);
    }
  }, [text, scene, loading, image]);

  const onKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') submit();
  };

  const reset = () => {
    setText('');
    setImage(null);
    setResult(null);
    setNote('');
    setError('');
    setSavedAt('');
    setSource('');
  };

  const canSubmit = (text.trim() || image) && !loading && !imgBusy;

  return (
    <>
      <section className="hero">
        <h1>把一闪而过，变成能用的东西</h1>
        <p>
          课间的半句话、晚自习卡住的题、半夜冒出来的念头 —— 扔进来，它替你分出
          <b> 类型、标签、待办、知识点、什么时候再看 </b>，然后存进你自己的灵感库。
        </p>
      </section>

      {dueCount > 0 && (
        <Link className="due-banner" href="/review">
          <span className="due-dot" />
          <span>
            今天有 <b>{dueCount}</b> 条在等你回看
          </span>
          <span className="spacer" />
          <span className="due-go">去看看 ▸</span>
        </Link>
      )}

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

      <div
        className={'card' + (dragging ? ' card-drag' : '')}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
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

        <h2 className="card-title">02 · 原样写下来，或者拍张照</h2>
        <textarea
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          placeholder="例：数学又错在二次函数求最值，顶点算对了但忘记讨论开口方向……（也可以直接 Ctrl+V 粘截图，或把错题照片拖进来）"
          maxLength={2000}
        />

        {image && (
          <div className="img-row">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="thumb" src={image.dataUrl} alt="待识别的图片" />
            <div className="img-meta">
              <div>
                已附一张图 · {image.w}×{image.h} · 约 {Math.round(image.bytes / 1024)} KB
              </div>
              <div className="muted">会先让视觉模型把图里的字读出来，再整理成卡片</div>
            </div>
            <button className="btn btn-ghost btn-small" type="button" onClick={() => setImage(null)}>
              移除图片
            </button>
          </div>
        )}

        <div className="input-foot">
          <span className="counter">{text.length} / 2000</span>
          <button
            className="btn btn-ghost btn-small"
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={imgBusy}
          >
            {imgBusy ? '处理图片…' : image ? '换一张图' : '📷 传图片'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) loadImage(f);
            }}
          />
          <button className="btn btn-ghost btn-small" type="button" onClick={useSample}>
            塞个示例
          </button>
          <span className="spacer" />
          {(text || image) && (
            <button className="btn btn-ghost btn-small" type="button" onClick={reset}>
              清空
            </button>
          )}
          <button className="btn btn-primary" type="button" onClick={submit} disabled={!canSubmit}>
            {loading ? (image ? '识别中…' : '整理中…') : image ? '识别并整理 ▸' : 'AI 整理 ▸'}
          </button>
        </div>
        <p className="muted" style={{ marginTop: 8 }}>
          快捷键：Ctrl / ⌘ + Enter 直接提交 · 图片支持拍照、截图、拖拽、粘贴四种进法
        </p>
      </div>

      {error && (
        <div className="notice notice-error" style={{ marginTop: 16 }}>
          {error}
        </div>
      )}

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

            {result.ocr && (
              <div className="block block-ocr">
                <div className="block-label">图片里读到的</div>
                <div className="block-body ocr-body">{result.ocr}</div>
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
