import { NextResponse } from 'next/server';
import { aiConfigured, callModel, normalize } from '@/lib/ai';
import { fallbackAnalyze } from '@/lib/fallback';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: '请求体不是合法 JSON' }, { status: 400 });
  }

  const content = typeof body?.content === 'string' ? body.content.trim() : '';
  const scene = typeof body?.scene === 'string' ? body.scene.trim() : '';

  if (!content) {
    return NextResponse.json({ ok: false, error: '内容是空的，先写点什么吧' }, { status: 400 });
  }
  if (content.length > 2000) {
    return NextResponse.json({ ok: false, error: '一次最多 2000 字，太长的话拆成几条更准' }, { status: 400 });
  }

  // ① 有 Key 就走真模型
  if (aiConfigured()) {
    try {
      const obj = await callModel({ content, scene });
      return NextResponse.json({ ok: true, source: 'ai', data: normalize(obj, content) });
    } catch (err) {
      // ② 真模型挂了 → 静默退回本地规则，绝不让页面报错中断（答辩现场很关键）
      const data = fallbackAnalyze({ content, scene });
      return NextResponse.json({
        ok: true,
        source: 'local',
        fallbackReason: String(err?.message || err).slice(0, 200),
        data: normalize(data, content),
      });
    }
  }

  // ③ 完全没配 Key，纯本地规则
  const data = fallbackAnalyze({ content, scene });
  return NextResponse.json({ ok: true, source: 'local', data: normalize(data, content) });
}
