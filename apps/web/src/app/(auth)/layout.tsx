import Link from 'next/link';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ position: 'relative', minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '48px 16px', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', top: 24, left: 24, zIndex: 20 }}><Link href='/' style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13, textDecoration: 'none', padding: '6px 12px', borderRadius: 8, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}>Back to home</Link></div>
      <div style={{ position: 'relative', zIndex: 1, marginBottom: 28, textAlign: 'center' }}><Link href='/' style={{ color: '#fff', fontWeight: 700, fontSize: 20, textDecoration: 'none' }}>Codex</Link></div>
      <div style={{ position: 'relative', zIndex: 1, width: '70%', maxWidth: 520, minWidth: 300 }}>{children}</div>
    </div>
  );
}
