'use client';
import { useEffect, useState } from 'react';
import type { Annotation } from '@/lib/types';
import { ProposalCard } from './ProposalCard';

interface Props {
  queue: Annotation[]; // proposals of the running session, oldest first
  valid: (n: number) => boolean;
  mock: boolean;
  onApprove: (a: Annotation) => void;
  onReject: (a: Annotation) => void;
  onShow: (n: number) => void;
  onFocus: (a: Annotation | null, measures: number[]) => void; // the card on show (drawn as a ghost, measure lit)
}

/** Non-modal card in the corner. Never times out; unhandled cards wait (and go to review at End). */
export function PopupQueue({ queue, valid, mock, onApprove, onReject, onShow, onFocus }: Props) {
  const [i, setI] = useState(0);
  const idx = Math.min(i, Math.max(0, queue.length - 1));
  const a = queue[idx];
  const focus = a ? (a.measure != null ? [a.measure] : a.measureCandidates ?? []) : [];
  const key = `${a?.id}|${focus.join(',')}`;
  useEffect(() => { onFocus(a ?? null, focus); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!a) return null;
  return (
    <div className="card popup" role="dialog" aria-modal="false" aria-label="Proposed annotation" data-testid="popup">
      <ProposalCard key={a.id} a={a} valid={valid} mock={mock} keys index={idx} count={queue.length}
        onApprove={onApprove} onReject={onReject} onShow={onShow}
        onPrev={() => setI((idx - 1 + queue.length) % queue.length)} onNext={() => setI((idx + 1) % queue.length)} />
    </div>
  );
}
