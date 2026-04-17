'use client';
import { useEffect, useState } from 'react';
import api from '@/lib/api';

interface Transaction {
  id: string;
  amount: number | string;
  status: string;
  createdAt: string;
  userId: string;
}

export default function AdminPaymentsPage() {
  const [txns, setTxns] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    api.get<{ data: { transactions: Transaction[] } }>('/admin/payments?page=1&pageSize=50')
      .then(r => setTxns(r.data.transactions ?? []))
      .catch(() => {
        setError('Something went wrong while loading transactions. Please try again.');
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div style={{ padding: 32 }}>
      <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 800, marginBottom: 8 }}>Payment History</h1>
      <p style={{ color: 'rgba(255,255,255,0.5)', marginBottom: 32 }}>{txns.length} transactions</p>
      {error && (
        <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', color: '#f87171', fontSize: 12 }}>
          <strong style={{ fontWeight: 700 }}>Something went wrong.</strong> {error}
        </div>
      )}
      {loading ? <p style={{ color: 'rgba(255,255,255,0.5)' }}>Loading...</p> : txns.length === 0 ? (
        <div style={{ borderRadius: 16, padding: 40, textAlign: 'center', background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.1)' }}>
          <p style={{ color: 'rgba(255,255,255,0.6)' }}>No transactions yet. Payments will appear here when users purchase certificates.</p>
        </div>
      ) : (
        <div style={{ borderRadius: 16, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.4)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'rgba(255,255,255,0.08)' }}>
                {['ID', 'Amount', 'Status', 'Date'].map(h => (
                  <th key={h} style={{ padding: '14px 16px', textAlign: 'left', color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {txns.map(t => (
                <tr key={t.id} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                  <td style={{ padding: '12px 16px', color: 'rgba(255,255,255,0.6)', fontSize: 12, fontFamily: 'monospace' }}>{t.id.slice(0,8)}...</td>
                  <td style={{ padding: '12px 16px', color: '#34d399', fontSize: 14, fontWeight: 700 }}>${Number(t.amount).toFixed(2)}</td>
                  <td style={{ padding: '12px 16px' }}><span style={{ padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: t.status === 'COMPLETED' ? 'rgba(16,185,129,0.2)' : 'rgba(245,158,11,0.2)', color: t.status === 'COMPLETED' ? '#6ee7b7' : '#fcd34d' }}>{t.status}</span></td>
                  <td style={{ padding: '12px 16px', color: 'rgba(255,255,255,0.6)', fontSize: 13 }}>{new Date(t.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}