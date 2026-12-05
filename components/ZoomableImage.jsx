'use client';

import { useEffect, useState } from 'react';

/**
 * 记录里的图：卡片上显示缩略图，点开在页内放大（不走新标签——
 * 浏览器会拦掉 data: URL 的顶层跳转，所以这里自己做一层浮层）。
 */
export default function ZoomableImage({ image, alt = '记录时拍的图' }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!image?.dataUrl) return null;

  return (
    <>
      <button className="item-img" type="button" onClick={() => setOpen(true)} title="点开看大图">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image.dataUrl} alt={alt} loading="lazy" />
      </button>

      {open && (
        <div className="img-zoom" role="dialog" aria-modal="true" onClick={() => setOpen(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image.dataUrl} alt={alt} />
          <button
            className="img-zoom-close"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
            }}
          >
            关闭 ✕
          </button>
        </div>
      )}
    </>
  );
}
