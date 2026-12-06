import { Suspense } from 'react';
import { Workspace } from '@/components/Workspace';

export default function ScorePage() {
  return (
    <Suspense fallback={<div className="empty">Loading score…</div>}>
      <Workspace />
    </Suspense>
  );
}
