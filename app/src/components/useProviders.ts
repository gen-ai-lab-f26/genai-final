'use client';
import { useEffect, useState } from 'react';

export interface Providers { claude: boolean; deepgram: boolean }

let cached: Promise<Providers> | null = null;
/** Which real services the server has keys for (null while loading). */
export function useProviders() {
  const [p, setP] = useState<Providers | null>(null);
  useEffect(() => {
    cached ??= fetch('/api/status').then((r) => r.json()).catch(() => ({ claude: false, deepgram: false }));
    cached.then(setP);
  }, []);
  return p;
}
