'use client';

/**
 * Certificate Page — /certificates/[courseId]
 *
 * Shows the verified certificate for a completed course.
 * Allows the learner to download it as a PDF (via browser print) or share it.
 *
 * Fetches: GET /api/v1/certificates/:courseId
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import api from '@/lib/api';
import { ApiError } from '@/lib/api';

interface Certificate {
  id: string;
  courseId: string;
  userId: string;
  verified: boolean;
  issuedAt: string;
  course?: { title: string; category: string; certificatePrice?: number | null };
  learner?: { displayName: string; email: string };
  user?: { displayName: string };
  transaction?: { status: string; amount: number; currency: string } | null;
}

interface CourseDetail {
  id: string;
  title: string;
  category: string;
  certificatePrice: number | null;
}

export default function CertificatePage() {
  const params = useParams();
  const courseId = params.courseId as string;
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const certRef = useRef<HTMLDivElement>(null);

  const [cert, setCert] = useState<Certificate | null>(null);
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [discountCode, setDiscountCode] = useState('');
  const [purchaseLoading, setPurchaseLoading] = useState(false);
  const [verifyingPayment, setVerifyingPayment] = useState(false);

  const paymentState = searchParams.get('payment');
  const txRef = searchParams.get('tx_ref');

  const loadCertificate = useCallback(async () => {
    if (!courseId) return;

    setLoading(true);
    setError(null);

    try {
      const response = await api.get<{ data?: { certificate?: Certificate } }>(`/certificates/${courseId}`);
      const certificate = response.data?.certificate ?? null;
      setCert(certificate);
      if (certificate?.course) {
        setCourse({
          id: certificate.courseId,
          title: certificate.course.title,
          category: certificate.course.category,
          certificatePrice: certificate.course.certificatePrice ?? null,
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setCert(null);
        try {
          const response = await api.get<{ data?: { course?: CourseDetail } } | CourseDetail>(`/courses/${courseId}`);
          const fallbackCourse = (
            typeof response === 'object' && response !== null && 'data' in response
              ? response.data?.course ?? null
              : response
          ) as CourseDetail | null;
          setCourse(fallbackCourse);
          setError(null);
        } catch (courseErr) {
          setError(courseErr instanceof Error ? courseErr.message : 'Certificate not found');
        }
      } else {
        setError(err instanceof Error ? err.message : 'Certificate not found');
      }
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    void loadCertificate();
  }, [loadCertificate]);

  useEffect(() => {
    if (paymentState !== 'return' || !courseId) {
      return;
    }

    let cancelled = false;

    const finalizeReturn = async () => {
      if (txRef) {
        setVerifyingPayment(true);
        setNotice('Confirming your certificate payment...');

        try {
          await api.post(`/certificates/${courseId}/verify-payment`, { txRef });
          if (!cancelled) {
            setNotice('Payment confirmed. Your verified certificate is ready.');
          }
        } catch (err) {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Failed to confirm payment');
          }
        } finally {
          if (!cancelled) {
            setVerifyingPayment(false);
            await loadCertificate();
          }
        }

        return;
      }

    };

    void finalizeReturn();

    return () => {
      cancelled = true;
    };
  }, [courseId, loadCertificate, paymentState, txRef]);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  const handleCopyLink = useCallback(() => {
    navigator.clipboard.writeText(window.location.href).catch(() => {});
    setNotice('Certificate link copied to clipboard.');
  }, []);

  const handlePurchase = useCallback(async () => {
    if (!courseId) return;

    setPurchaseLoading(true);
    setError(null);
    setNotice(null);

    try {
      const response = await api.post<{ data?: { sessionUrl?: string } }>(`/certificates/${courseId}/purchase`, {
        discountCode: discountCode.trim() || undefined,
      });
      const sessionUrl = response.data?.sessionUrl;

      if (!sessionUrl) {
        throw new Error('Payment checkout URL was not returned');
      }

      window.location.href = sessionUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start certificate checkout');
      setPurchaseLoading(false);
    }
  }, [courseId, discountCode]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 400 }}>
        <div style={{ width: 32, height: 32, borderRadius: '50%', border: '2px solid transparent', borderTopColor: '#00f5ff', animation: 'spin 1s linear infinite' }} />
      </div>
    );
  }

  if (error || !cert) {
    return (
      <div style={{ maxWidth: 480, margin: '0 auto', padding: 32, textAlign: 'center' }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>📜</div>
        <h2 style={{ color: '#fff', fontSize: 18, fontWeight: 700, marginBottom: 8 }}>No Certificate Found</h2>
        <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 14, marginBottom: 24 }}>
          {error ?? 'Complete the course and purchase a certificate to view it here.'}
        </p>
        <button onClick={() => router.push(`/courses/${courseId}`)}
          style={{ padding: '10px 24px', borderRadius: 10, background: 'rgba(0,245,255,0.1)', border: '1px solid rgba(0,245,255,0.3)', color: '#00f5ff', fontSize: 14, cursor: 'pointer', fontWeight: 600 }}>
          Go to Course
        </button>
      </div>
    );
  }

  const issuedDate = new Date(cert.issuedAt).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric',
  });

  const displayName = cert.learner?.displayName ?? cert.user?.displayName ?? user?.email ?? 'Learner';
  const courseTitle = cert.course?.title ?? course?.title ?? 'Course';
  const category = cert.course?.category ?? course?.category ?? '';
  const certificatePrice = cert.course?.certificatePrice ?? course?.certificatePrice ?? null;

  return (
    <div style={{ maxWidth: 900, margin: '0 auto' }}>
      {/* Page header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <button onClick={() => router.back()}
          style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', fontSize: 14, cursor: 'pointer' }}>
          ← Back
        </button>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={handleCopyLink}
            style={{ padding: '8px 16px', borderRadius: 10, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.7)', fontSize: 13, cursor: 'pointer' }}>
            🔗 Share
          </button>
          <button onClick={handlePrint}
            style={{ padding: '8px 20px', borderRadius: 10, background: 'linear-gradient(135deg,rgba(0,245,255,0.2),rgba(139,92,246,0.2))', border: '1px solid rgba(0,245,255,0.4)', color: '#fff', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>
            ⬇ Download PDF
          </button>
        </div>
      </div>

      {notice && (
        <div style={{ marginBottom: 16, padding: '12px 16px', borderRadius: 12, background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.2)', color: '#10b981', fontSize: 13, fontWeight: 600 }}>
          {notice}
        </div>
      )}

      {error && cert && (
        <div style={{ marginBottom: 16, padding: '12px 16px', borderRadius: 12, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', color: '#fca5a5', fontSize: 13 }}>
          {error}
        </div>
      )}

      {/* Certificate card */}
      <div ref={certRef} className="certificate-card"
        style={{
          position: 'relative',
          borderRadius: 20,
          padding: '60px 56px',
          background: 'linear-gradient(135deg, rgba(10,10,26,0.98) 0%, rgba(20,10,40,0.98) 100%)',
          border: '2px solid rgba(0,245,255,0.3)',
          boxShadow: '0 0 60px rgba(0,245,255,0.08), 0 0 120px rgba(139,92,246,0.05)',
          textAlign: 'center',
          overflow: 'hidden',
        }}>

        {/* Corner decorations */}
        {['0 0', '100% 0', '0 100%', '100% 100%'].map((pos, i) => (
          <div key={i} style={{
            position: 'absolute',
            width: 60, height: 60,
            top: pos.split(' ')[1] === '0' ? 16 : 'auto',
            bottom: pos.split(' ')[1] === '100%' ? 16 : 'auto',
            left: pos.split(' ')[0] === '0' ? 16 : 'auto',
            right: pos.split(' ')[0] === '100%' ? 16 : 'auto',
            borderTop: (pos.split(' ')[1] === '0') ? '2px solid rgba(0,245,255,0.4)' : 'none',
            borderBottom: (pos.split(' ')[1] === '100%') ? '2px solid rgba(0,245,255,0.4)' : 'none',
            borderLeft: (pos.split(' ')[0] === '0') ? '2px solid rgba(0,245,255,0.4)' : 'none',
            borderRight: (pos.split(' ')[0] === '100%') ? '2px solid rgba(0,245,255,0.4)' : 'none',
          }} />
        ))}

        {/* Logo */}
        <div style={{ marginBottom: 24 }}>
          <span style={{ fontSize: 28, fontWeight: 800, background: 'linear-gradient(135deg,#00f5ff,#8b5cf6)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            ⚡ Codex
          </span>
        </div>

        {/* Certificate label */}
        <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: 11, letterSpacing: '0.25em', textTransform: 'uppercase', marginBottom: 8 }}>
          {cert.verified ? 'Certificate of Completion — Verified' : 'Certificate of Completion'}
        </p>

        {/* Divider */}
        <div style={{ width: 80, height: 2, background: 'linear-gradient(90deg,transparent,rgba(0,245,255,0.5),transparent)', margin: '0 auto 32px' }} />

        {/* Subtitle */}
        <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14, marginBottom: 12 }}>
          This certifies that
        </p>

        {/* Learner name */}
        <h1 style={{
          fontSize: 'clamp(24px, 5vw, 40px)',
          fontWeight: 800,
          marginBottom: 20,
          background: 'linear-gradient(135deg,#fff,rgba(255,255,255,0.8))',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          fontFamily: 'Space Grotesk, system-ui, sans-serif',
        }}>
          {displayName}
        </h1>

        <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14, marginBottom: 12 }}>
          has successfully completed
        </p>

        {/* Course title */}
        <h2 style={{
          fontSize: 'clamp(18px, 3vw, 26px)',
          fontWeight: 700,
          color: '#00f5ff',
          marginBottom: 8,
          fontFamily: 'Space Grotesk, system-ui, sans-serif',
        }}>
          {courseTitle}
        </h2>

        {category && (
          <p style={{ color: 'rgba(255,255,255,0.3)', fontSize: 12, marginBottom: 32 }}>
            {category}
          </p>
        )}

        {/* Divider */}
        <div style={{ width: 120, height: 1, background: 'rgba(255,255,255,0.08)', margin: '0 auto 32px' }} />

        {/* Footer: date + verification */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 20 }}>
          <div style={{ textAlign: 'left' }}>
            <p style={{ color: 'rgba(255,255,255,0.25)', fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 4 }}>Issued on</p>
            <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 14, fontWeight: 600 }}>{issuedDate}</p>
          </div>

          <div style={{ textAlign: 'center' }}>
            <div style={{ width: 48, height: 48, borderRadius: '50%', background: cert.verified ? 'rgba(16,185,129,0.15)' : 'rgba(255,255,255,0.05)', border: `2px solid ${cert.verified ? '#10b981' : 'rgba(255,255,255,0.1)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 6px', fontSize: 22 }}>
              {cert.verified ? '✅' : '📜'}
            </div>
            <p style={{ color: cert.verified ? '#10b981' : 'rgba(255,255,255,0.3)', fontSize: 10, fontWeight: 600, letterSpacing: '0.05em' }}>
              {cert.verified ? 'VERIFIED' : 'UNVERIFIED'}
            </p>
          </div>

          <div style={{ textAlign: 'right' }}>
            <p style={{ color: 'rgba(255,255,255,0.25)', fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 4 }}>Certificate ID</p>
            <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 11, fontFamily: 'monospace' }}>{cert.id.slice(0, 8).toUpperCase()}</p>
          </div>
        </div>
      </div>

      {/* Info panel */}
      {!cert.verified && (
        <div style={{ marginTop: 20, padding: '16px 20px', borderRadius: 12, background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)' }}>
          <p style={{ color: '#f59e0b', fontSize: 13, fontWeight: 600, marginBottom: 4 }}>⚠️ Unverified Certificate</p>
          <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 13 }}>
            To get a verified certificate with your name on it, complete the hosted checkout below.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 12, marginTop: 16 }}>
            <input
              value={discountCode}
              onChange={(event) => setDiscountCode(event.target.value.toUpperCase())}
              placeholder="Discount code"
              style={{
                minWidth: 0,
                padding: '12px 14px',
                borderRadius: 10,
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.1)',
                color: '#fff',
                fontSize: 14,
              }}
            />
            <button
              onClick={handlePurchase}
              disabled={purchaseLoading || verifyingPayment}
              style={{
                padding: '12px 18px',
                borderRadius: 10,
                background: 'linear-gradient(135deg, rgba(0,245,255,0.24), rgba(16,185,129,0.24))',
                border: '1px solid rgba(0,245,255,0.35)',
                color: '#fff',
                fontSize: 14,
                cursor: purchaseLoading || verifyingPayment ? 'not-allowed' : 'pointer',
                fontWeight: 700,
                opacity: purchaseLoading || verifyingPayment ? 0.7 : 1,
              }}
            >
              {purchaseLoading ? 'Redirecting...' : verifyingPayment ? 'Verifying...' : `Pay${certificatePrice ? ` $${certificatePrice}` : ''}`}
            </button>
          </div>

          <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: 12, marginTop: 10 }}>
            Hosted checkout supports card, bank transfer, USSD, and mobile money.
          </p>
        </div>
      )}

      {/* Print styles */}
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .certificate-card, .certificate-card * { visibility: visible; }
          .certificate-card { position: fixed; top: 0; left: 0; width: 100vw; padding: 40px; background: white !important; color: black !important; border: none !important; box-shadow: none !important; }
        }
      `}</style>
    </div>
  );
}
