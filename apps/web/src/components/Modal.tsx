'use client';

import { useEffect, useRef } from 'react';

interface ModalProps {
  open: boolean;
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  onConfirm?: () => void;
  confirmLabel?: string;
  confirmDanger?: boolean;
  loading?: boolean;
}

export default function Modal({ open, title, children, onClose, onConfirm, confirmLabel = 'Confirm', confirmDanger, loading }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      aria-modal="true" role="dialog" aria-label={title}
    >
      {/* Backdrop */}
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)' }} />

      {/* Panel */}
      <div ref={ref} style={{
        position: 'relative', zIndex: 1, width: '100%', maxWidth: 440,
        background: 'rgba(10,10,25,0.98)', border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: 20, padding: 28, boxShadow: '0 24px 80px rgba(0,0,0,0.6)',
      }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <h2 style={{ color: '#fff', fontSize: 17, fontWeight: 700, margin: 0 }}>{title}</h2>
          <button onClick={onClose} aria-label="Close"
            style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', fontSize: 20, cursor: 'pointer', lineHeight: 1, padding: '2px 6px' }}>
            ✕
          </button>
        </div>

        {/* Body */}
        <div style={{ marginBottom: onConfirm ? 24 : 0 }}>{children}</div>

        {/* Footer */}
        {onConfirm && (
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button onClick={onClose} disabled={loading}
              style={{ padding: '9px 20px', borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: 'pointer', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)' }}>
              Cancel
            </button>
            <button onClick={onConfirm} disabled={loading}
              style={{
                padding: '9px 20px', borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: 'pointer',
                background: confirmDanger ? 'rgba(239,68,68,0.2)' : 'rgba(0,245,255,0.15)',
                border: `1px solid ${confirmDanger ? 'rgba(239,68,68,0.4)' : 'rgba(0,245,255,0.35)'}`,
                color: confirmDanger ? '#ef4444' : '#00f5ff',
                opacity: loading ? 0.6 : 1,
              }}>
              {loading ? 'Please wait…' : confirmLabel}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
