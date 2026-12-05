import './globals.css';
import './v2.css';
import './v2-light.css';
import { SettingsProvider } from '../lib/useSettings';
import { ThemeProvider } from '../lib/useTheme';
import { StaffAuthProvider } from '../lib/staffAuthContext';
import SessionGuard from '../components/SessionGuard';
import BrandAccentInjector from '../components/BrandAccentInjector';
import ServiceWorkerRegister from '../components/ServiceWorkerRegister';

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export const metadata = {
  title: 'McLoud Jobs',
  description: 'McLoud Construction job management',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/favicon.ico' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <ThemeProvider>
          <StaffAuthProvider>
            <SettingsProvider>
              <BrandAccentInjector />
              <ServiceWorkerRegister />
              <SessionGuard>{children}</SessionGuard>
            </SettingsProvider>
          </StaffAuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
