'use client';

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

type PopupType = 'info' | 'success' | 'error' | 'warning';

interface ToastItem {
  id: number;
  type: PopupType;
  title: string;
  message?: string;
}

interface ConfirmState {
  open: boolean;
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
  confirmDanger: boolean;
  /** If set, renders a textarea and resolves with the entered text */
  inputLabel?: string;
  inputPlaceholder?: string;
  inputValue: string;
}

interface PopupContextValue {
  /** Show a toast notification */
  notify: (title: string, type?: PopupType, message?: string) => void;
  /** Show a confirm dialog — resolves true/false */
  confirm: (opts: {
    title?: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
  }) => Promise<boolean>;
  /** Show a prompt dialog with a textarea — resolves with the entered text or null if cancelled */
  prompt: (opts: {
    title?: string;
    message: string;
    inputLabel?: string;
    inputPlaceholder?: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
  }) => Promise<string | null>;
}

const PopupContext = createContext<PopupContextValue | undefined>(undefined);

const TOAST_STYLES: Record<PopupType, { icon: string; color: string; bg: string; border: string }> = {
  success: { icon: '✓', color: '#10b981', bg: 'rgba(16,185,129,0.12)', border: 'rgba(16,185,129,0.3)' },
  error:   { icon: '✕', color: '#ef4444', bg: 'rgba(239,68,68,0.12)',  border: 'rgba(239,68,68,0.3)' },
  info:    { icon: 'ℹ', color: '#00f5ff', bg: 'rgba(0,245,255,0.10)',  border: 'rgba(0,245,255,0.25)' },
  warning: { icon: '⚠', color: '#f59e0b', bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.3)' },
};

export function PopupProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState>({
    open: false,
    title: 'Please confirm',
    message: '',
    confirmText: 'Confirm',
    cancelText: 'Cancel',
    confirmDanger: false,
    inputValue: '',
  });

  const pendingResolve = useRef<((value: boolean | string | null) => void) | null>(null);
  const isPromptMode = useRef(false);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((title: string, type: PopupType = 'info', message?: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    const nextToast: ToastItem = { id, type, title, ...(message !== undefined ? { message } : {}) };
    setToasts((prev) => [...prev.slice(-4), nextToast]);
    window.setTimeout(() => dismiss(id), 5000);
  }, [dismiss]);

  const confirm = useCallback((opts: {
    title?: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
  }) => {
    isPromptMode.current = false;
    setConfirmState({
      open: true,
      title: opts.title ?? 'Please confirm',
      message: opts.message,
      confirmText: opts.confirmText ?? 'Confirm',
      cancelText: opts.cancelText ?? 'Cancel',
      confirmDanger: opts.danger ?? false,
      inputValue: '',
    });
    return new Promise<boolean>((resolve) => {
      pendingResolve.current = resolve as (v: boolean | string | null) => void;
    });
  }, []);

  const prompt = useCallback((opts: {
    title?: string;
    message: string;
    inputLabel?: string;
    inputPlaceholder?: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
  }) => {
    isPromptMode.current = true;
    setConfirmState({
      open: true,
      title: opts.title ?? 'Enter details',
      message: opts.message,
      confirmText: opts.confirmText ?? 'Submit',
      cancelText: opts.cancelText ?? 'Cancel',
      confirmDanger: opts.danger ?? false,
      ...(opts.inputLabel !== undefined ? { inputLabel: opts.inputLabel } : {}),
      ...(opts.inputPlaceholder !== undefined ? { inputPlaceholder: opts.inputPlaceholder } : {}),
      inputValue: '',
    });
    return new Promise<string | null>((resolve) => {
      pendingResolve.current = resolve as (v: boolean | string | null) => void;
    });
  }, []);

  const closeDialog = useCallback((confirmed: boolean) => {
    const val = isPromptMode.current
      ? (confirmed ? confirmState.inputValue : null)
      : confirmed;
    setConfirmState((prev) => ({ ...prev, open: false }));
    if (pendingResolve.current) {
      pendingResolve.current(val);
      pendingResolve.current = null;
    }
  }, [confirmState.inputValue]);

  const value = useMemo<PopupContextValue>(() => ({ notify, confirm, prompt }), [notify, confirm, prompt]);

  return (
    <PopupContext.Provider value={value}>
      {children}

      {/* ── Confirm / Prompt Modal ─────────────────────────────────────── */}
      {confirmState.open && (
        <div
          role="dialog" aria-modal="true"
          style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
        >
          {/* Backdrop */}
          <div onClick={() => closeDialog(false)}
            style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(8px)' }} />

          {/* Panel */}
          <div style={{
            position: 'relative', zIndex: 1, width: '100%', maxWidth: 440,
            background: 'rgba(8,8,22,0.99)', border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 20, padding: 28, boxShadow: '0 32px 80px rgba(0,0,0,0.7)',
          }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <h2 style={{ color: '#fff', fontSize: 17, fontWeight: 700, margin: 0 }}>{confirmState.title}</h2>
              <button onClick={() => closeDialog(false)} aria-label="Close"
                style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.35)', fontSize: 20, cursor: 'pointer', lineHeight: 1, padding: '2px 6px' }}>
                ✕
              </button>
            </div>

            {/* Message */}
            <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 14, lineHeight: 1.6, margin: '0 0 20px' }}>
              {confirmState.message}
            </p>

            {/* Optional textarea input */}
            {confirmState.inputLabel !== undefined && (
              <div style={{ marginBottom: 20 }}>
                {confirmState.inputLabel && (
                  <label style={{ display: 'block', color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                    {confirmState.inputLabel}
                  </label>
                )}
                <textarea
                  rows={3}
                  value={confirmState.inputValue}
                  onChange={(e) => setConfirmState((prev) => ({ ...prev, inputValue: e.target.value }))}
                  placeholder={confirmState.inputPlaceholder}
                  autoFocus
                  style={{
                    width: '100%', boxSizing: 'border-box',
                    background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 10, padding: '10px 12px', color: '#fff', fontSize: 13,
                    resize: 'vertical', outline: 'none', fontFamily: 'inherit',
                  }}
                />
              </div>
            )}

            {/* Footer */}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button onClick={() => closeDialog(false)}
                style={{ padding: '9px 20px', borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: 'pointer', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)' }}>
                {confirmState.cancelText}
              </button>
              <button onClick={() => closeDialog(true)}
                style={{
                  padding: '9px 20px', borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer',
                  background: confirmState.confirmDanger ? 'rgba(239,68,68,0.2)' : 'linear-gradient(135deg,rgba(0,245,255,0.2),rgba(139,92,246,0.2))',
                  border: `1px solid ${confirmState.confirmDanger ? 'rgba(239,68,68,0.4)' : 'rgba(0,245,255,0.35)'}`,
                  color: confirmState.confirmDanger ? '#ef4444' : '#00f5ff',
                }}>
                {confirmState.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Toast stack — top-right ────────────────────────────────────── */}
      <div style={{
        position: 'fixed', top: 20, right: 20, zIndex: 99999,
        display: 'flex', flexDirection: 'column', gap: 10,
        pointerEvents: 'none',
      }}>
        {toasts.map((t) => {
          const s = TOAST_STYLES[t.type];
          return (
            <div key={t.id}
              style={{
                pointerEvents: 'all',
                display: 'flex', alignItems: 'flex-start', gap: 12,
                padding: '14px 16px', borderRadius: 14, minWidth: 280, maxWidth: 380,
                background: 'rgba(8,8,22,0.98)',
                border: `1px solid ${s.border}`,
                boxShadow: `0 8px 32px rgba(0,0,0,0.5)`,
                backdropFilter: 'blur(20px)',
                animation: 'toastIn 0.25s ease',
              }}>
              {/* Icon badge */}
              <div style={{
                width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                background: s.bg, border: `1px solid ${s.border}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 12, fontWeight: 700, color: s.color,
              }}>
                {s.icon}
              </div>
              {/* Text */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ color: '#fff', fontSize: 13, fontWeight: 600, margin: 0, lineHeight: 1.3 }}>{t.title}</p>
                {t.message && <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 12, margin: '3px 0 0', lineHeight: 1.4 }}>{t.message}</p>}
              </div>
              {/* Dismiss */}
              <button onClick={() => dismiss(t.id)} aria-label="Dismiss"
                style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.3)', fontSize: 16, cursor: 'pointer', padding: '0 2px', lineHeight: 1, flexShrink: 0 }}>
                ✕
              </button>
            </div>
          );
        })}
      </div>

      <style>{`
        @keyframes toastIn {
          from { opacity: 0; transform: translateX(40px); }
          to   { opacity: 1; transform: translateX(0); }
        }
      `}</style>
    </PopupContext.Provider>
  );
}

export function usePopup(): PopupContextValue {
  const ctx = useContext(PopupContext);
  if (!ctx) throw new Error('usePopup must be used within PopupProvider');
  return ctx;
}
