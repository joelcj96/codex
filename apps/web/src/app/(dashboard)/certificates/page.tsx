'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

interface Certificate {
  id: string;
  courseId: string;
  learnerId: string;
  verified: boolean;
  issuedAt: string;
  course?: { title: string; category: string; difficulty: string; certificatePrice?: number | null };
}

// ─── Verified Certificate Modal ───────────────────────────────────────────────

function VerifyModal({ cert, onClose }: { cert: Certificate; onClose: () => void }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const price = cert.course?.certificatePrice;

  const handlePurchase = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.post<any>(`/certificates/${cert.courseId}/purchase`, {});
      const checkoutUrl = res?.data?.checkoutUrl ?? res?.data?.data?.checkoutUrl ?? res?.checkoutUrl;
      if (checkoutUrl) {
        window.location.href = checkoutUrl;
      } else {
        setError('Payment link not available. Please try again later.');
      }
    } catch (err: any) {
      const msg = err?.body?.error ?? err?.message ?? 'Payment failed. Please try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ background: 'rgba(8,8,22,0.99)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 20, padding: 32, width: '100%', maxWidth: 480, backdropFilter: 'blur(20px)' }}>
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>🎓</div>
          <h2 style={{ color: '#fff', fontSize: 20, fontWeight: 800, marginBottom: 6 }}>Get Verified Certificate</h2>
          <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14 }}>{cert.course?.title ?? 'Course'}</p>
        </div>

        {/* What you get */}
        <div style={{ borderRadius: 12, padding: '16px 20px', background: 'rgba(0,245,255,0.05)', border: '1px solid rgba(0,245,255,0.15)', marginBottom: 20 }}>
          <p style={{ color: '#00f5ff', fontSize: 13, fontWeight: 700, marginBottom: 10 }}>What you get:</p>
          {[
            'Official verified certificate with your name',
            'Shareable link for LinkedIn & employers',
            'Printable PDF certificate',
            'Proof of completion with verification code',
          ].map((item, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span style={{ color: '#10b981', fontSize: 14 }}>✓</span>
              <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13 }}>{item}</span>
            </div>
          ))}
        </div>

        {/* Price */}
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          {price ? (
            <>
              <div style={{ color: '#fff', fontSize: 32, fontWeight: 800 }}>${price} USD</div>
              <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: 12, marginTop: 4 }}>One-time payment · Instant delivery</p>
            </>
          ) : (
            <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 14 }}>This course does not offer a paid verified certificate.</p>
          )}
        </div>

        {/* Error */}
        {error && (
          <div style={{ borderRadius: 10, padding: '10px 14px', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#ef4444', fontSize: 13, marginBottom: 16 }}>
            {error}
          </div>
        )}

        {/* Actions */}
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={onClose}
            style={{ flex: 1, padding: '12px', borderRadius: 10, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', fontSize: 14 }}>
            Cancel
          </button>
          {price && (
            <button onClick={handlePurchase} disabled={loading}
              style={{ flex: 2, padding: '12px', borderRadius: 10, background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', border: 'none', color: '#000', cursor: loading ? 'not-allowed' : 'pointer', fontSize: 14, fontWeight: 700, opacity: loading ? 0.7 : 1 }}>
              {loading ? 'Processing...' : `Pay $${price} & Get Verified`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function CertificatesPage() {
  const { user } = useAuth();
  const [certs, setCerts] = useState<Certificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [verifyingCert, setVerifyingCert] = useState<Certificate | null>(null);

  const loadCerts = () => {
    if (!user?.sub) return;
    setLoading(true);
    api.get<any>(`/users/${user.sub}/certificates`)
      .then(r => setCerts(r.data?.certificates ?? r.data?.data?.certificates ?? []))
      .catch(() => setCerts([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadCerts(); }, [user?.sub]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownload = (cert: Certificate) => {
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(`
      <html><head><title>Certificate — ${cert.course?.title}</title>
      <style>
        body { font-family: Georgia, serif; text-align: center; padding: 60px; background: #fff; margin: 0; }
        .border { border: 8px double #c9a84c; padding: 40px; max-width: 700px; margin: 0 auto; }
        h1 { color: #c9a84c; font-size: 36px; margin-bottom: 8px; }
        h2 { color: #333; font-size: 24px; margin: 20px 0; }
        p { color: #555; font-size: 16px; line-height: 1.6; }
        .badge { display: inline-block; background: #10b981; color: #fff; padding: 6px 18px; border-radius: 999px; font-size: 13px; font-weight: bold; margin-top: 12px; }
        .date { color: #999; font-size: 13px; margin-top: 32px; }
        @media print { body { padding: 20px; } }
      </style></head>
      <body><div class="border">
        <h1>🎓 Certificate of Completion</h1>
        <p style="color:#999;font-size:14px">This certifies that</p>
        <h2>${user?.email ?? 'Course Graduate'}</h2>
        <p>has successfully completed</p>
        <h2 style="color:#c9a84c">${cert.course?.title ?? 'Course'}</h2>
        <p>${cert.course?.category ?? ''} · ${cert.course?.difficulty ?? ''}</p>
        ${cert.verified ? '<div class="badge">✓ Verified Certificate</div>' : '<div style="color:#888;font-size:13px;margin-top:12px">Completion Certificate</div>'}
        <p class="date">Issued: ${new Date(cert.issuedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
      </div>
      <script>window.onload = () => window.print();</script>
      </body></html>
    `);
    win.document.close();
  };

  const cardStyle: React.CSSProperties = {
    borderRadius: 16, padding: 24,
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.07)',
    position: 'relative', overflow: 'hidden',
  };

  return (
    <div>
      {verifyingCert && <VerifyModal cert={verifyingCert} onClose={() => setVerifyingCert(null)} />}

      <div style={{ marginBottom: 32, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 800, marginBottom: 8 }}>🏆 My Certificates</h1>
          <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 14 }}>
            Free completion certificates are ready to download. Upgrade to a verified certificate to share with employers.
          </p>
        </div>
        <button onClick={loadCerts} disabled={loading}
          style={{ padding: '8px 16px', borderRadius: 10, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)', fontSize: 13, cursor: 'pointer', flexShrink: 0 }}>
          {loading ? '⟳ Loading…' : '⟳ Refresh'}
        </button>
      </div>

      {loading ? (
        <p style={{ color: 'rgba(255,255,255,0.4)' }}>Loading certificates...</p>
      ) : certs.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: 'center', padding: 48 }}>
          <div style={{ fontSize: 64, marginBottom: 16 }}>🎓</div>
          <h2 style={{ color: '#fff', fontSize: 20, fontWeight: 700, marginBottom: 8 }}>No certificates yet</h2>
          <p style={{ color: 'rgba(255,255,255,0.4)', marginBottom: 24 }}>
            Complete a course and pass the final exam to earn your certificate.
          </p>
          <Link href="/courses" style={{ background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', color: '#000', padding: '10px 24px', borderRadius: 10, fontSize: 14, fontWeight: 700, textDecoration: 'none' }}>
            Browse Courses
          </Link>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(320px,1fr))', gap: 16 }}>
          {certs.map(cert => (
            <div key={cert.id} style={cardStyle}>
              {/* Decorative corner */}
              <div style={{ position: 'absolute', top: 0, right: 0, width: 100, height: 100, borderRadius: '0 0 0 100px', background: cert.verified ? 'rgba(16,185,129,0.08)' : 'rgba(0,245,255,0.05)' }} />

              {/* Status badge */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                <span style={{ fontSize: 32 }}>🎓</span>
                <span style={{
                  fontSize: 11, padding: '4px 12px', borderRadius: 999, fontWeight: 700,
                  background: cert.verified ? 'rgba(16,185,129,0.15)' : 'rgba(0,245,255,0.1)',
                  color: cert.verified ? '#10b981' : '#00f5ff',
                  border: `1px solid ${cert.verified ? 'rgba(16,185,129,0.3)' : 'rgba(0,245,255,0.2)'}`,
                }}>
                  {cert.verified ? '✓ Verified' : 'Completion'}
                </span>
              </div>

              {/* Course info */}
              <h3 style={{ color: '#fff', fontSize: 16, fontWeight: 700, marginBottom: 6 }}>
                {cert.course?.title ?? 'Course Certificate'}
              </h3>
              {cert.course && (
                <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13, marginBottom: 4 }}>
                  {cert.course.category} · {cert.course.difficulty}
                </p>
              )}
              <p style={{ color: 'rgba(255,255,255,0.25)', fontSize: 12, marginBottom: 16 }}>
                Issued {new Date(cert.issuedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
              </p>

              {/* Unverified upgrade prompt */}
              {!cert.verified && (
                <div style={{ borderRadius: 8, padding: '8px 12px', background: 'rgba(245,158,11,0.07)', border: '1px solid rgba(245,158,11,0.18)', marginBottom: 12 }}>
                  <p style={{ color: '#f59e0b', fontSize: 12, margin: 0 }}>
                    💡 Upgrade to a verified certificate to share with employers
                    {cert.course?.certificatePrice ? ` — $${cert.course.certificatePrice}` : ''}
                  </p>
                </div>
              )}

              {/* Actions */}
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => handleDownload(cert)}
                  style={{ flex: 1, padding: '8px', borderRadius: 8, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.6)', fontSize: 13, cursor: 'pointer' }}>
                  ⬇ Download
                </button>
                {cert.verified ? (
                  <Link href={`/courses/${cert.courseId}`}
                    style={{ flex: 1, textAlign: 'center', padding: '8px', borderRadius: 8, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', color: '#10b981', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
                    View Course
                  </Link>
                ) : (
                  <button onClick={() => setVerifyingCert(cert)}
                    style={{ flex: 1, padding: '8px', borderRadius: 8, background: 'linear-gradient(135deg,rgba(0,245,255,0.2),rgba(139,92,246,0.2))', border: '1px solid rgba(0,245,255,0.35)', color: '#00f5ff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                    Get Verified ✓
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
