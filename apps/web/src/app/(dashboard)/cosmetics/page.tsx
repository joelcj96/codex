'use client';

import {useEffect, useState } from 'react';
import Link from 'next/link';
import { usePopup } from '@/contexts/PopupContext';

interface Cosmetic {
  id: string;
  name: string;
  icon: string;
  cost: number;
  type: 'badge' | 'banner' | 'streak';
  owned: boolean;
}

const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export default function CosmeticsPage() {
  const [shop, setShop] = useState<Cosmetic[]>([]);
  const [loading, setLoading] = useState(true);
  const [purchasing, setPurchasing] = useState(false);
  const [playerXP, setPlayerXP] = useState(0);
  const { notify } = usePopup();

  useEffect(() => {
    fetchShop();
  }, []);

  async function fetchShop() {
    try {
      setLoading(true);
      const res = await fetch(`${base}/engagement/cosmetics`, {
        credentials: 'include',
      });
      const data = await res.json();
      setShop(data.data.shop);

      // Fetch XP info
      const overviewRes = await fetch(`${base}/engagement/overview`, {
        credentials: 'include',
      });
      const overviewData = await overviewRes.json();
      setPlayerXP(overviewData.data.rewards.totalXP);
    } catch (err) {
      notify('Failed to load cosmetics shop', 'error');
    } finally {
      setLoading(false);
    }
  }

  async function purchaseCosmetic(cosmeticId: string) {
    try {
      setPurchasing(true);
      const res = await fetch(`${base}/engagement/cosmetics/apply`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cosmeticId }),
      });

      if (!res.ok) {
        const err = await res.json();
        notify(err.error || 'Purchase failed', 'error');
        return;
      }

      const data = await res.json();
      notify(`${shop.find((c) => c.id === cosmeticId)?.name} purchased!`, 'success');
      fetchShop();
    } catch (err) {
      notify('Purchase failed', 'error');
    } finally {
      setPurchasing(false);
    }
  }

  const categories = {
    badge: shop.filter((c) => c.type === 'badge'),
    banner: shop.filter((c) => c.type === 'banner'),
    streak: shop.filter((c) => c.type === 'streak'),
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 via-slate-800 to-slate-900 p-4 md:p-8">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-4xl font-bold bg-gradient-to-r from-purple-400 to-pink-400 bg-clip-text text-transparent mb-2">
            ✨ Cosmetics Shop
          </h1>
          <div className="flex items-center gap-4">
            <p className="text-slate-400">Customize your profile with premium cosmetics</p>
            <div className="text-2xl font-bold text-amber-300">{playerXP.toLocaleString()} XP</div>
          </div>
        </div>

        {loading ? (
          <div className="text-center text-slate-400 py-12">Loading shop...</div>
        ) : (
          <>
            {/* Badges Section */}
            <div className="mb-12">
              <h2 className="text-2xl font-bold text-slate-200 mb-4 flex items-center gap-2">
                <span>🏅 Badges</span>
                <span className="text-sm font-normal text-slate-400">Profile badges</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {categories.badge.map((item) => (
                  <CosmeticCard
                    key={item.id}
                    item={item}
                    playerXP={playerXP}
                    onPurchase={() => purchaseCosmetic(item.id)}
                    purchasing={purchasing}
                  />
                ))}
              </div>
            </div>

            {/* Banners Section */}
            <div className="mb-12">
              <h2 className="text-2xl font-bold text-slate-200 mb-4 flex items-center gap-2">
                <span>🚩 Banners</span>
                <span className="text-sm font-normal text-slate-400">Profile headers</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {categories.banner.map((item) => (
                  <CosmeticCard
                    key={item.id}
                    item={item}
                    playerXP={playerXP}
                    onPurchase={() => purchaseCosmetic(item.id)}
                    purchasing={purchasing}
                  />
                ))}
              </div>
            </div>

            {/* Streak Items */}
            <div className="mb-12">
              <h2 className="text-2xl font-bold text-slate-200 mb-4 flex items-center gap-2">
                <span>🏆 Streak Items</span>
                <span className="text-sm font-normal text-slate-400">Special unlocks</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {categories.streak.map((item) => (
                  <CosmeticCard
                    key={item.id}
                    item={item}
                    playerXP={playerXP}
                    onPurchase={() => purchaseCosmetic(item.id)}
                    purchasing={purchasing}
                  />
                ))}
              </div>
            </div>
          </>
        )}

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

interface CosmeticCardProps {
  item: Cosmetic;
  playerXP: number;
  onPurchase: () => void;
  purchasing: boolean;
}

function CosmeticCard({ item, playerXP, onPurchase, purchasing }: CosmeticCardProps) {
  const canAfford = playerXP >= item.cost && !item.owned;
  return (
    <div className="backdrop-blur-xl bg-white/5 rounded-xl border border-white/10 p-4 hover:border-white/20 transition-all">
      <div className="text-center mb-4">
        <div className="text-5xl mb-2">{item.icon}</div>
        <h3 className="text-lg font-bold text-slate-200">{item.name}</h3>
      </div>

      {item.owned ? (
        <div className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-green-500/20 text-green-300">
          <span>✓ Owned</span>
        </div>
      ) : (
        <>
          <div className="mb-4 flex items-center justify-center gap-2 text-amber-300 font-semibold">
            <span>🪙 {item.cost} XP</span>
          </div>
          <button
            onClick={onPurchase}
            disabled={!canAfford || purchasing}
            className={`w-full px-4 py-2 rounded-lg font-semibold transition-all ${
              canAfford
                ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white hover:shadow-lg hover:shadow-purple-500/50'
                : 'bg-white/5 text-slate-400 cursor-not-allowed'
            }`}
          >
            {purchasing ? 'Purchasing...' : 'Purchase'}
          </button>
        </>
      )}
    </div>
  );
}
