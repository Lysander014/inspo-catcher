import './globals.css';
import NavBar from '@/components/NavBar';

export const metadata = {
  title: '灵感捕手 InspoCatcher',
  description: '把一闪而过的碎片，整理成能执行的知识与任务。',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="zh-CN">
      <body>
        <NavBar />
        <main className="page">{children}</main>
        <footer className="foot">
          灵感捕手 InspoCatcher · 学生版 V1.0 · 素材只保存在你自己的账号里
        </footer>
      </body>
    </html>
  );
}
