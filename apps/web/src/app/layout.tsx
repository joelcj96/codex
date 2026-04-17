import type { Metadata } from 'next';
import './globals.css';
import dynamic from 'next/dynamic';
import { AuthProvider } from '@/contexts/AuthContext';
import { I18nProvider } from '@/contexts/I18nContext';
import { PopupProvider } from '@/contexts/PopupContext';

const LandingHeroBackground = dynamic(() => import('@/components/LandingHeroBackground'), { ssr: false });

export const metadata: Metadata = {
  title: { default: 'Codex AI E-Learning Platform', template: '%s | Codex' },
  description: 'Adaptive learning, professional networking, and real-time community  powered by AI. Study every course free. Pay only for a verified certificate.',
};

export default function RootLayout({ children }: { children: React.ReactNode }): JSX.Element {
  return (
    <html lang="en" className="dark">
      <body className="bg-dark-900 text-white antialiased">
        <I18nProvider>
          <PopupProvider>
            <AuthProvider>
              <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
                <LandingHeroBackground />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(5,5,16,0.18) 0%, rgba(5,5,16,0.5) 52%, rgba(5,5,16,0.84) 100%)',
                  }}
                />
              </div>
              <main className="relative z-10">{children}</main>
            </AuthProvider>
          </PopupProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
