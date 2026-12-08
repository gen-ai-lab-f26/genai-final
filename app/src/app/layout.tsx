import type { Metadata } from 'next';
import '@fontsource-variable/source-sans-3/wght.css';
import '@fontsource-variable/source-sans-3/wght-italic.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Stand',
  description: 'Practice workspace for string players: score, recording and spoken annotations.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
