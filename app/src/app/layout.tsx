import type { Metadata } from 'next';
import '@fontsource-variable/bodoni-moda/opsz.css';
import '@fontsource-variable/bodoni-moda/opsz-italic.css';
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
