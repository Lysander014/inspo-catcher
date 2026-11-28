'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { supabase, supabaseReady } from '@/lib/supabase';

const LINKS = [
  { href: '/', label: '记录' },
  { href: '/review', label: '回看' },
  { href: '/history', label: '灵感库' },
  { href: '/login', label: '账号' },
];

export default function NavBar() {
  const pathname = usePathname();
  const [email, setEmail] = useState(null);

  useEffect(() => {
    if (!supabaseReady) return;
    let alive = true;

    supabase.auth.getSession().then(({ data }) => {
      if (alive) setEmail(data?.session?.user?.email ?? null);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setEmail(session?.user?.email ?? null);
    });

    return () => {
      alive = false;
      sub?.subscription?.unsubscribe?.();
    };
  }, []);

  return (
    <nav className="nav">
      <div className="nav-inner">
        <Link href="/" className="brand">
          <span className="brand-mark">✦</span>
          <span>灵感捕手</span>
        </Link>

        {!supabaseReady && <span className="nav-badge">演示模式 · 本地存储</span>}
        {supabaseReady && email && <span className="nav-badge">{email}</span>}

        <div className="nav-links">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={'nav-link' + (pathname === l.href ? ' active' : '')}
            >
              {l.label}
            </Link>
          ))}
        </div>
      </div>
    </nav>
  );
}
