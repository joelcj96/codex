'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePopup } from '@/contexts/PopupContext';

interface Referral {
  friendId: string;
  code: string;
  earnedXP: number;
  convertedAt: string;
}

const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export default function ReferralTrackingPage() {
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [conversions, setConversions] = useState(0);
  const [totalEarned, setTotalEarned] = useState(0);
  const [loading, setLoading] = useState(true);
  const { notify } = usePopup();

  useEffect(() => {
    fetchConversions();
  }, []);

  async function fetchConversions() {
    try {
      setLoading(true);
      const res = await fetch(`${base}/engagement/referrals/conversions`, {
        credentials: 'include',
      });
      const data = await res.json();
      setReferrals(data.data.referrals);
      setConversions(data.data.conversions);
      setTotalEarned(data.data.totalEarned);
    } catch (err) {
      notify('Failed to load referral data', 'error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 via-slate-800 to-slate-900 p-4 md:p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-4xl font-bold bg-gradient-to-r from-green-400 to-emerald-400 bg-clip-text text-transparent mb-2">
            🎯 Referral Conversions
          </h1>
          <p className="text-slate-400">Track who you've invited and your earnings</p>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
          <div className="backdrop-blur-xl bg-white/5 rounded-xl border border-white/10 p-6">
            <div className="text-slate-400 text-sm mb-1">Total Conversions</div>
            <div className="text-4xl font-bold text-green-400">{conversions}</div>
          </div>
          <div className="backdrop-blur-xl bg-white/5 rounded-xl border border-white/10 p-6">
            <div className="text-slate-400 text-sm mb-1">Total XP Earned</div>
            <div className="text-4xl font-bold text-amber-300">{totalEarned.toLocaleString()}</div>
          </div>
        </div>

        {/* Referrals Table */}
        <div className="backdrop-blur-xl bg-white/5 rounded-2xl border border-white/10 overflow-hidden shadow-2xl">
          {loading ? (
            <div className="p-8 text-center text-slate-400">Loading conversions...</div>
          ) : referrals.length === 0 ? (
            <div className="p-8 text-center text-slate-400">
              <p className="mb-4">No referral conversions yet</p>
              <p className="text-sm">Invite friends using your referral code from the Momentum center</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-white/10 border-b border-white/10">
                    <th className="px-6 py-4 text-left text-sm font-semibold text-slate-200">#</th>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-slate-200">Code Used</th>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-slate-200">XP Earned</th>
                    <th className="px-6 py-4 text-left text-sm font-semibold text-slate-200">Converted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {referrals.map((ref, index) => (
                    <tr
                      key={index}
                      className={`transition-colors ${
                        index % 2 === 0 ? 'bg-white/5' : 'bg-white/2'
                      } hover:bg-white/10`}
                    >
                      <td className="px-6 py-4 text-left font-semibold text-green-400">{index + 1}</td>
                      <td className="px-6 py-4 text-left">
                        <code className="text-cyan-300 bg-black/20 px-3 py-1 rounded text-sm">{ref.code}</code>
                      </td>
                      <td className="px-6 py-4 text-left">
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-500/20 text-amber-300 text-sm font-semibold">
                          +{ref.earnedXP} XP
                        </span>
                      </td>
                      <td className="px-6 py-4 text-left text-slate-400 text-sm">
                        {new Date(ref.convertedAt).toLocaleDateString()} at{' '}
                        {new Date(ref.convertedAt).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Info Box */}
        <div className="mt-8 backdrop-blur-xl bg-blue-500/10 rounded-xl border border-blue-400/20 p-6">
          <h3 className="text-lg font-semibold text-blue-300 mb-2">💡 How it works</h3>
          <ul className="text-blue-200/80 space-y-2 text-sm">
            <li>✓ Generate a unique referral code in the Momentum center</li>
            <li>✓ Share it with friends</li>
            <li>✓ When they sign up and complete their first lesson, you both earn XP</li>
            <li>✓ Track all conversions here</li>
          </ul>
        </div>

        {/* Back Link */}
        <div className="mt-8 text-center">
          <Link
            href="/momentum"
            className="inline-flex items-center gap-2 px-6 py-2 rounded-lg bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-900 font-semibold hover:shadow-lg hover:shadow-cyan-500/50 transition-all"
          >
            ← Back to Momentum
          </Link>
        </div>
      </div>
    </div>
  );
}
