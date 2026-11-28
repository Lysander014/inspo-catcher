import { NextResponse } from 'next/server';
import { aiConfigured, callModel, callVisionModel, normalize } from '@/lib/ai';
import { fallbackAnalyze } from '@/lib/fallback';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// 图片识别比纯文本慢，Vercel 免费版函数上限 10s，付费版按这里给的值放宽
export const maxDuration = 60;

const MAX_IMAGE_CHARS = 6_000_000; // 约 4.4MB 图片，客户端已压到 200KB 上下

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: '请求体不是合法 JSON' }, { status: 400 });
  }

  const content = typeof body?.content === 'string' ? body.content.trim() : '';
  const scene = typeof body?.scene === 'string' ? body.scene.trim() : '';
  const image = typeof body?.image === 'string' ? body.image.trim() : '';
  const hasImage = image.length > 0;

  if (!content && !hasImage) {
    return NextResponse.json({ ok: false, error: '内容是空的，先写点什么，或者拍张照' }, { status: 400 });
  }
  if (content.length > 2000) {
    return NextResponse.json({ ok: false, error: '一次最多 2000 字，太长的话拆成几条更准' }, { status: 400 });
  }
  if (image.length > MAX_IMAGE_CHARS) {
    return NextResponse.json({ ok: false, error: '图片太大了，请重拍或截图后再传' }, { status: 413 });
  }

  // ① 带图：走视觉模型（GLM-4V），先把图里的字读出来再整理
  if (hasImage) {
    if (!aiConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          error: '图片识别需要 AI Key。现在没配 Key，纯文本部分仍可用本地规则。',
          needKey: true,
        },
        { status: 400 },
      );
    }
    try {
      const { obj, model } = await callVisionModel({ content, scene, image });
      return NextResponse.json({ ok: true, source: 'ai', mode: 'vision', model, data: normalize(obj, content) });
    } catch (err) {
      const reason = String(err?.message || err).slice(0, 200);
      // 图里没读出东西、但用户自己写了字 → 退回文本处理，别让页面空着
      if (content) {
        try {
          const obj = await callModel({ content, scene });
          return NextResponse.json({
            ok: true,
            source: 'ai',
            mode: 'text-fallback',
            fallbackReason: `图片识别失败（${reason}），已按你写的文字整理`,
            data: normalize(obj, content),
          });
        } catch {
          /* 继续往下走本地规则 */
        }
        return NextResponse.json({
          ok: true,
          source: 'local',
          mode: 'text-fallback',
          fallbackReason: `图片识别失败（${reason}），已按你写的文字用本地规则整理`,
          data: normalize(fallbackAnalyze({ content, scene }), content),
        });
      }
      return NextResponse.json(
        { ok: false, error: `图片识别失败：${reason}`, retryable: true },
        { status: 502 },
      );
    }
  }

  // ② 纯文本 + 有 Key → 真模型
  if (aiConfigured()) {
    try {
      const obj = await callModel({ content, scene });
      return NextResponse.json({ ok: true, source: 'ai', mode: 'text', data: normalize(obj, content) });
    } catch (err) {
      // 真模型挂了 → 静默退回本地规则，绝不让页面报错中断（答辩现场很关键）
      const data = fallbackAnalyze({ content, scene });
      return NextResponse.json({
        ok: true,
        source: 'local',
        mode: 'text',
        fallbackReason: String(err?.message || err).slice(0, 200),
        data: normalize(data, content),
      });
    }
  }

  // ③ 完全没配 Key，纯本地规则
  const data = fallbackAnalyze({ content, scene });
  return NextResponse.json({ ok: true, source: 'local', mode: 'text', data: normalize(data, content) });
}
