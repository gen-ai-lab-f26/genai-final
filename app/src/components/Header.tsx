'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useProviders } from './useProviders';

/** Top bar plus a striped banner whenever a mock stands in for a real service. */
export function Header({ children, bare }: { children?: ReactNode; bare?: boolean }) {
  const p = useProviders();
  const mocks = p ? [!p.claude && 'Claude (measure reading + annotation extraction)', !p.deepgram && 'Deepgram (speech-to-text)'].filter(Boolean) : [];
  return (
    <>
      {!bare && (
        <header className="top">
          <Link href="/" className="brand">Stand</Link>
          {children}
        </header>
      )}
      {mocks.length > 0 && (
        <div className="mockbar" data-testid="mockbar">
          <b>MOCK MODE</b> — no API key for {mocks.join(' and ')}. Those parts run on local stand-ins and are marked <span className="badge mock">mock</span> wherever they appear.
        </div>
      )}
    </>
  );
}
