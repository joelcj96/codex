'use client';
import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import api, { getAccessToken } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { usePopup } from '@/contexts/PopupContext';
import LoadingSkeleton from '@/components/LoadingSkeleton';
import { buildLoginHref, getCurrentRelativeUrl } from '@/lib/redirects';

interface Badge { id: string; name: string; description: string; iconUrl?: string; }
interface Enrollment { courseId: string; courseTitle: string; completionPercent: number; completedAt: string | null; }
interface ProfileData {
  id: string; displayName: string; avatarUrl: string | null; bio: string | null; role: string;
  city?: string | null; country?: string | null;
  interests: string[]; learningGoals: string[]; totalXP: number; level: number; streak: number;
  followerCount: number; followingCount: number; isFollowing: boolean; canMessage: boolean;
  completionPercent?: number; completionPercentage?: number; badges: Badge[];
  enrollments?: Enrollment[]; createdAt?: string;
}

const ROLE_COLORS: Record<string,string> = { ADMIN:'#ef4444', INSTRUCTOR:'#8b5cf6', EMPLOYER:'#f59e0b', LEARNER:'#00f5ff' };
const ROLE_LABELS: Record<string,string> = { ADMIN:'Platform Admin', INSTRUCTOR:'Course Instructor', EMPLOYER:'Employer', LEARNER:'Student' };

function xpForLevel(n: number) { return n * n * 100; }
function levelProgress(xp: number, level: number) {
  const cur = xpForLevel(level), next = xpForLevel(level + 1);
  if (next <= cur) return 100;
  return Math.min(Math.round(((xp - cur) / (next - cur)) * 100), 100);
}

function EditModal({ profile, onClose, onSave }: { profile: ProfileData; onClose: () => void; onSave: (u: Partial<ProfileData>) => void }) {
  const API_BASE = (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_API_URL) || 'http://localhost:4000/api/v1';
  const [bio, setBio] = useState(profile.bio ?? '');
  const [displayName, setDisplayName] = useState(profile.displayName ?? '');
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl ?? '');
  const [city, setCity] = useState(profile.city ?? '');
  const [country, setCountry] = useState(profile.country ?? '');
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleAvatarFileChange = async (file: File | null) => {
    if (!file) return;

    setUploadError(null);
    setUploadingAvatar(true);
    try {
      const token = getAccessToken();
      const formData = new FormData();
      formData.append('avatar', file);

      const requestInit: RequestInit = {
        method: 'POST',
        credentials: 'include',
        body: formData,
      };

      if (token) {
        requestInit.headers = { Authorization: `Bearer ${token}` };
      }

      const response = await fetch(`${API_BASE}/users/me/avatar`, {
        ...requestInit,
      });

      if (!response.ok) {
        throw new Error('Failed to upload profile picture');
      }

      const payload = await response.json();
      const uploadedUrl = payload?.data?.user?.avatarUrl;
      if (typeof uploadedUrl === 'string' && uploadedUrl.length > 0) {
        setAvatarUrl(uploadedUrl);
      }
    } catch {
      setUploadError('Could not upload profile picture. Please try again.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await api.put<any>('/users/me/profile', {
        bio,
        displayName,
        avatarUrl: avatarUrl.trim() ? avatarUrl.trim() : null,
        city: city.trim() ? city.trim() : null,
        country: country.trim() ? country.trim() : null,
      });
      onSave({
        bio,
        displayName,
        avatarUrl: avatarUrl.trim() ? avatarUrl.trim() : null,
        city: city.trim() ? city.trim() : null,
        country: country.trim() ? country.trim() : null,
      });
      onClose();
    }
    catch { } finally { setSaving(false); }
  };
  const inp: React.CSSProperties = { width:'100%', borderRadius:10, padding:'10px 14px', background:'rgba(255,255,255,0.06)', border:'1px solid rgba(255,255,255,0.12)', color:'#fff', fontSize:14, outline:'none', boxSizing:'border-box' };
  return (
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.75)', zIndex:100, display:'flex', alignItems:'center', justifyContent:'center', padding:20 }}>
      <div style={{ background:'rgba(8,8,22,0.98)', border:'1px solid rgba(255,255,255,0.1)', borderRadius:20, padding:28, width:'100%', maxWidth:460 }}>
        <h2 style={{ color:'#fff', fontSize:18, fontWeight:700, marginBottom:20 }}>Edit Profile</h2>
        <div style={{ marginBottom:14 }}>
          <label style={{ color:'rgba(255,255,255,0.5)', fontSize:12, display:'block', marginBottom:6 }}>Display Name</label>
          <input value={displayName} onChange={e=>setDisplayName(e.target.value)} style={inp} />
        </div>
        <div style={{ marginBottom:14 }}>
          <label style={{ color:'rgba(255,255,255,0.5)', fontSize:12, display:'block', marginBottom:6 }}>Profile Picture URL</label>
          <input value={avatarUrl} onChange={e=>setAvatarUrl(e.target.value)} style={inp} placeholder="https://..." />
        </div>
        <div style={{ marginBottom:14 }}>
          <label style={{ color:'rgba(255,255,255,0.5)', fontSize:12, display:'block', marginBottom:6 }}>Upload Profile Picture</label>
          <input
            type="file"
            accept="image/*"
            onChange={e => void handleAvatarFileChange(e.target.files?.[0] ?? null)}
            style={{ color:'rgba(255,255,255,0.7)', fontSize:12 }}
          />
          {uploadingAvatar && (
            <div style={{ color:'rgba(255,255,255,0.5)', fontSize:12, marginTop:6 }}>Uploading image...</div>
          )}
          {uploadError && (
            <div style={{ color:'#f87171', fontSize:12, marginTop:6 }}>{uploadError}</div>
          )}
        </div>
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12, marginBottom:14 }}>
          <div>
            <label style={{ color:'rgba(255,255,255,0.5)', fontSize:12, display:'block', marginBottom:6 }}>City</label>
            <input value={city} onChange={e=>setCity(e.target.value)} style={inp} placeholder="e.g. Nairobi" />
          </div>
          <div>
            <label style={{ color:'rgba(255,255,255,0.5)', fontSize:12, display:'block', marginBottom:6 }}>Country</label>
            <input value={country} onChange={e=>setCountry(e.target.value)} style={inp} placeholder="e.g. Kenya" />
          </div>
        </div>
        <div style={{ marginBottom:22 }}>
          <label style={{ color:'rgba(255,255,255,0.5)', fontSize:12, display:'block', marginBottom:6 }}>Bio / Headline</label>
          <textarea value={bio} onChange={e=>setBio(e.target.value)} rows={4} style={{ ...inp, resize:'vertical' }} placeholder="Tell people about yourself..." />
        </div>
        <div style={{ display:'flex', gap:10 }}>
          <button onClick={onClose} style={{ flex:1, padding:'10px', borderRadius:10, background:'rgba(255,255,255,0.05)', border:'1px solid rgba(255,255,255,0.1)', color:'rgba(255,255,255,0.6)', cursor:'pointer', fontSize:14 }}>Cancel</button>
          <button onClick={save} disabled={saving} style={{ flex:1, padding:'10px', borderRadius:10, background:'linear-gradient(135deg,#00f5ff,#8b5cf6)', border:'none', color:'#000', cursor:'pointer', fontSize:14, fontWeight:700 }}>{saving?'Saving...':'Save Changes'}</button>
        </div>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const params = useParams();
  const router = useRouter();
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const { notify } = usePopup();
  const userId = params.userId as string;
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showEdit, setShowEdit] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace(buildLoginHref(getCurrentRelativeUrl()));
    }
  }, [authLoading, isAuthenticated, router]);

  useEffect(() => {
    if (!userId || authLoading || !isAuthenticated) return;
    let cancelled = false;
    setIsLoading(true);
    api.get<any>(`/users/${userId}/profile`)
      .then(res => { if (!cancelled) setProfile(res?.data?.profile ?? res?.data ?? res); })
      .catch(err => { if (!cancelled) setError(err?.message ?? 'Failed to load profile'); })
      .finally(() => { if (!cancelled) setIsLoading(false); });
    return () => { cancelled = true; };
  }, [userId, authLoading, isAuthenticated]);

  if (authLoading || isLoading) return <div style={{ maxWidth:760, margin:'0 auto' }}><LoadingSkeleton variant="card" count={1} className="mb-4" /></div>;

  if (error || !profile) return (
    <div style={{ maxWidth:760, margin:'0 auto', textAlign:'center', padding:48 }}>
      <div style={{ fontSize:48, marginBottom:16 }}></div>
      <p style={{ color:'rgba(255,255,255,0.5)', marginBottom:16 }}>{error ?? 'Profile not found'}</p>
      <button onClick={() => router.back()} style={{ color:'#00f5ff', background:'none', border:'none', cursor:'pointer', fontSize:14 }}>Go back</button>
    </div>
  );

  const isOwn = user?.sub === userId;
  const role = profile.role?.toUpperCase() ?? 'LEARNER';
  const isNonLearnerRole = role === 'ADMIN' || role === 'INSTRUCTOR' || role === 'EMPLOYER';
  const color = ROLE_COLORS[role] ?? '#00f5ff';
  const roleLabel = ROLE_LABELS[role] ?? role;
  const initials = profile.displayName?.charAt(0)?.toUpperCase() ?? '?';
  const xp = profile.totalXP ?? 0;
  const level = profile.level ?? 1;
  const progress = levelProgress(xp, level);
  const nextXP = xpForLevel(level + 1);
  const completion = profile.completionPercent ?? profile.completionPercentage ?? 0;
  const streak = profile.streak ?? 0;
  const tierColor = level >= 10 ? '#f59e0b' : level >= 5 ? '#8b5cf6' : '#00f5ff';
  const tierLabel = level >= 10 ? 'Gold' : level >= 5 ? 'Silver' : 'Bronze';
  const completedCourses = profile.enrollments?.filter(e => e.completedAt).length ?? 0;
  const totalCourses = profile.enrollments?.length ?? 0;

  const handleFollowToggle = async () => {
    if (isOwn || followBusy) return;

    setFollowBusy(true);
    try {
      if (profile.isFollowing) {
        await api.del(`/users/${profile.id}/follow`);
        setProfile((current) => current ? {
          ...current,
          isFollowing: false,
          followerCount: Math.max(0, current.followerCount - 1),
        } : current);
        notify('You have unfollowed this profile.', 'success');
      } else {
        await api.post(`/users/${profile.id}/follow`);
        setProfile((current) => current ? {
          ...current,
          isFollowing: true,
          followerCount: current.followerCount + 1,
        } : current);
        notify('You are now following this profile.', 'success');
      }
    } catch {
      notify('Could not update this connection right now.', 'error');
    } finally {
      setFollowBusy(false);
    }
  };

  const openMessageComposer = () => {
    const query = new URLSearchParams({
      userId: profile.id,
      name: profile.displayName,
    });
    router.push(`/messages?${query.toString()}`);
  };

  return (
    <motion.div initial={{ opacity:0, y:10 }} animate={{ opacity:1, y:0 }} transition={{ duration:0.4 }}>
      {showEdit && <EditModal profile={profile} onClose={() => setShowEdit(false)} onSave={u => setProfile(p => p ? { ...p, ...u } : p)} />}
      <div style={{ maxWidth:760, margin:'0 auto' }}>

        {/* Cover banner */}
        <div style={{ borderRadius:'20px 20px 0 0', height:130, background:'linear-gradient(135deg, '+color+'18, #8b5cf618, #050510)', border:'1px solid rgba(255,255,255,0.07)', borderBottom:'none', position:'relative', overflow:'hidden' }}>
          <div style={{ position:'absolute', inset:0, backgroundImage:'linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px)', backgroundSize:'40px 40px' }} />
          {!isNonLearnerRole && (
            <div style={{ position:'absolute', top:14, right:18, display:'flex', alignItems:'center', gap:6, background:tierColor+'18', border:'1px solid '+tierColor+'35', borderRadius:999, padding:'4px 12px' }}>
              <span style={{ color:tierColor, fontSize:12, fontWeight:700 }}>{tierLabel}  Level {level}</span>
            </div>
          )}
          <div style={{ position:'absolute', top:14, left:18 }}>
            <span style={{ fontSize:11, padding:'3px 10px', borderRadius:999, background:color+'18', color:color, border:'1px solid '+color+'30', fontWeight:700 }}>{roleLabel}</span>
          </div>
        </div>

        {/* Header */}
        <div style={{ background:'rgba(5,5,16,0.97)', border:'1px solid rgba(255,255,255,0.07)', borderTop:'none', borderRadius:'0 0 20px 20px', padding:'0 24px 24px', marginBottom:14 }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-end', marginBottom:14 }}>
            <div style={{ marginTop:-44, position:'relative' }}>
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt={profile.displayName} style={{ width:88, height:88, borderRadius:'50%', objectFit:'cover', border:'4px solid rgba(5,5,16,0.97)', boxShadow:'0 0 0 2px '+color+'50' }} />
              ) : (
                <div style={{ width:88, height:88, borderRadius:'50%', background:'linear-gradient(135deg,'+color+',#8b5cf6)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:34, fontWeight:700, color:'#000', border:'4px solid rgba(5,5,16,0.97)', boxShadow:'0 0 0 2px '+color+'50' }}>{initials}</div>
              )}
              <div style={{ position:'absolute', bottom:4, right:4, width:16, height:16, borderRadius:'50%', background:'#10b981', border:'2px solid rgba(5,5,16,0.97)' }} />
            </div>
            {isOwn ? (
              <button onClick={() => setShowEdit(true)} style={{ padding:'8px 18px', borderRadius:10, background:'rgba(255,255,255,0.06)', border:'1px solid rgba(255,255,255,0.12)', color:'rgba(255,255,255,0.75)', cursor:'pointer', fontSize:13, fontWeight:600 }}>Edit Profile</button>
            ) : (
              <div style={{ display:'flex', gap:10, flexWrap:'wrap' }}>
                <button onClick={() => void handleFollowToggle()} disabled={followBusy} style={{ padding:'8px 18px', borderRadius:10, background:profile.isFollowing ? 'rgba(255,255,255,0.06)' : 'linear-gradient(135deg,#00f5ff,#8b5cf6)', border:profile.isFollowing ? '1px solid rgba(255,255,255,0.12)' : 'none', color:profile.isFollowing ? 'rgba(255,255,255,0.75)' : '#000', cursor:'pointer', fontSize:13, fontWeight:700, minWidth:110 }}>{followBusy ? '...' : profile.isFollowing ? 'Following' : 'Follow'}</button>
                {profile.canMessage && <button onClick={openMessageComposer} style={{ padding:'8px 18px', borderRadius:10, background:'rgba(255,255,255,0.06)', border:'1px solid rgba(255,255,255,0.12)', color:'rgba(255,255,255,0.75)', cursor:'pointer', fontSize:13, fontWeight:600 }}>Message</button>}
              </div>
            )}
          </div>
          <h1 style={{ color:'#fff', fontSize:22, fontWeight:800, margin:'0 0 4px' }}>{profile.displayName}</h1>
          <p style={{ color:'rgba(255,255,255,0.5)', fontSize:14, margin:'0 0 10px', lineHeight:1.5 }}>{profile.bio ?? (isOwn ? 'Add a headline...' : 'Codex Student')}</p>
          <div style={{ display:'flex', gap:16, flexWrap:'wrap', marginBottom:16 }}>
            <span style={{ color:'rgba(255,255,255,0.35)', fontSize:12 }}> {roleLabel}</span>
            {profile.createdAt && <span style={{ color:'rgba(255,255,255,0.35)', fontSize:12 }}> Joined {new Date(profile.createdAt).toLocaleDateString('en-US',{month:'long',year:'numeric'})}</span>}
            {(profile.city || profile.country) && (
              <span style={{ color:'rgba(255,255,255,0.35)', fontSize:12 }}>
                 {profile.city ?? ''}{profile.city && profile.country ? ', ' : ''}{profile.country ?? ''}
              </span>
            )}
            {!isNonLearnerRole && <span style={{ color:'rgba(255,255,255,0.35)', fontSize:12 }}> {streak} day streak</span>}
          </div>
          <div style={{ display:'flex', gap:10, flexWrap:'wrap', marginBottom:16 }}>
            <div style={{ padding:'6px 12px', borderRadius:999, background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.08)', color:'rgba(255,255,255,0.65)', fontSize:12 }}>
              <strong style={{ color:'#fff' }}>{profile.followerCount}</strong> followers
            </div>
            <div style={{ padding:'6px 12px', borderRadius:999, background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.08)', color:'rgba(255,255,255,0.65)', fontSize:12 }}>
              <strong style={{ color:'#fff' }}>{profile.followingCount}</strong> following
            </div>
          </div>
          {!isNonLearnerRole && (
            <div style={{ background:'rgba(255,255,255,0.04)', borderRadius:12, padding:'12px 16px' }}>
              <div style={{ display:'flex', justifyContent:'space-between', marginBottom:6 }}>
                <span style={{ color:'rgba(255,255,255,0.45)', fontSize:12 }}>Level {level}  {level+1}</span>
                <span style={{ color:tierColor, fontSize:12, fontWeight:600 }}>{xp.toLocaleString()} XP</span>
              </div>
              <div style={{ height:8, borderRadius:999, background:'rgba(255,255,255,0.07)', overflow:'hidden' }}>
                <div style={{ height:'100%', width:progress+'%', background:'linear-gradient(90deg,'+tierColor+',#8b5cf6)', borderRadius:999, transition:'width 1s ease' }} />
              </div>
              <div style={{ color:'rgba(255,255,255,0.2)', fontSize:11, marginTop:4, textAlign:'right' }}>{(nextXP-xp).toLocaleString()} XP to next level</div>
            </div>
          )}
        </div>

        {/* Stats */}
        {!isNonLearnerRole && (
          <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:12, marginBottom:14 }}>
            {[
              { label:'Total XP', value:xp.toLocaleString(), icon:'', color:'#8b5cf6' },
              { label:'Courses', value:completedCourses+'/'+totalCourses, icon:'', color:'#10b981' },
              { label:'Progress', value:Math.round(completion)+'%', icon:'', color:'#00f5ff' },
              { label:'Badges', value:profile.badges?.length ?? 0, icon:'', color:'#f59e0b' },
            ].map(s => (
              <div key={s.label} style={{ borderRadius:16, padding:'16px 12px', background:'rgba(255,255,255,0.03)', border:'1px solid rgba(255,255,255,0.07)', textAlign:'center' }}>
                <div style={{ fontSize:24, marginBottom:6 }}>{s.icon}</div>
                <div style={{ color:s.color, fontWeight:800, fontSize:20 }}>{s.value}</div>
                <div style={{ color:'rgba(255,255,255,0.4)', fontSize:11, marginTop:4 }}>{s.label}</div>
              </div>
            ))}
          </div>
        )}

        {/* About */}
        <div style={{ borderRadius:16, padding:20, background:'rgba(255,255,255,0.03)', border:'1px solid rgba(255,255,255,0.07)', marginBottom:14 }}>
          <h2 style={{ color:'#fff', fontSize:15, fontWeight:700, marginBottom:10 }}>About</h2>
          {profile.bio ? <p style={{ color:'rgba(255,255,255,0.6)', fontSize:14, lineHeight:1.7, margin:0 }}>{profile.bio}</p>
            : <p style={{ color:'rgba(255,255,255,0.2)', fontSize:13, fontStyle:'italic', margin:0 }}>{isOwn ? 'Click Edit Profile to add a bio.' : 'No bio yet.'}</p>}
        </div>

        {/* Skills */}
        {(profile.interests?.length ?? 0) > 0 && (
          <div style={{ borderRadius:16, padding:20, background:'rgba(255,255,255,0.03)', border:'1px solid rgba(255,255,255,0.07)', marginBottom:14 }}>
            <h2 style={{ color:'#fff', fontSize:15, fontWeight:700, marginBottom:12 }}>Skills & Interests</h2>
            <div style={{ display:'flex', flexWrap:'wrap', gap:8 }}>
              {profile.interests.map(i => <span key={i} style={{ padding:'5px 14px', borderRadius:999, background:'rgba(0,245,255,0.07)', color:'#00f5ff', border:'1px solid rgba(0,245,255,0.18)', fontSize:13 }}>{i}</span>)}
            </div>
          </div>
        )}

        {/* Courses */}
        {!isNonLearnerRole && (profile.enrollments?.length ?? 0) > 0 && (
          <div style={{ borderRadius:16, padding:20, background:'rgba(255,255,255,0.03)', border:'1px solid rgba(255,255,255,0.07)', marginBottom:14 }}>
            <h2 style={{ color:'#fff', fontSize:15, fontWeight:700, marginBottom:14 }}> Courses</h2>
            <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
              {profile.enrollments!.map(e => (
                <div key={e.courseId} style={{ display:'flex', alignItems:'center', gap:14 }}>
                  <div style={{ width:40, height:40, borderRadius:10, background:e.completedAt?'rgba(16,185,129,0.12)':'rgba(0,245,255,0.07)', border:'1px solid '+(e.completedAt?'rgba(16,185,129,0.25)':'rgba(0,245,255,0.18)'), display:'flex', alignItems:'center', justifyContent:'center', fontSize:18, flexShrink:0 }}>{e.completedAt?'':''}</div>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ color:'#fff', fontSize:13, fontWeight:600, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{e.courseTitle}</div>
                    <div style={{ height:4, borderRadius:999, background:'rgba(255,255,255,0.07)', marginTop:5, overflow:'hidden' }}>
                      <div style={{ height:'100%', width:e.completionPercent+'%', background:e.completedAt?'#10b981':'linear-gradient(90deg,#00f5ff,#8b5cf6)', borderRadius:999 }} />
                    </div>
                  </div>
                  <span style={{ color:e.completedAt?'#10b981':'rgba(255,255,255,0.4)', fontSize:12, fontWeight:600, flexShrink:0 }}>{e.completedAt?'Done':e.completionPercent+'%'}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Badges */}
        {!isNonLearnerRole && (profile.badges?.length ?? 0) > 0 && (
          <div style={{ borderRadius:16, padding:20, background:'rgba(255,255,255,0.03)', border:'1px solid rgba(255,255,255,0.07)', marginBottom:14 }}>
            <h2 style={{ color:'#fff', fontSize:15, fontWeight:700, marginBottom:14 }}> Achievements ({profile.badges.length})</h2>
            <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(88px,1fr))', gap:10 }}>
              {profile.badges.map(b => (
                <div key={b.id} style={{ borderRadius:14, padding:'14px 8px', background:'rgba(245,158,11,0.06)', border:'1px solid rgba(245,158,11,0.18)', textAlign:'center' }} title={b.description}>
                  <div style={{ fontSize:30, marginBottom:6 }}>{b.iconUrl ?? ''}</div>
                  <div style={{ color:'rgba(255,255,255,0.7)', fontSize:10, fontWeight:600 }}>{b.name}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Learning Goals */}
        {(profile.learningGoals?.length ?? 0) > 0 && (
          <div style={{ borderRadius:16, padding:20, background:'rgba(255,255,255,0.03)', border:'1px solid rgba(255,255,255,0.07)' }}>
            <h2 style={{ color:'#fff', fontSize:15, fontWeight:700, marginBottom:12 }}> Learning Goals</h2>
            <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
              {profile.learningGoals.map((g,i) => (
                <div key={i} style={{ display:'flex', alignItems:'flex-start', gap:10, padding:'10px 14px', borderRadius:10, background:'rgba(0,245,255,0.04)', border:'1px solid rgba(0,245,255,0.1)' }}>
                  <span style={{ color:'#00f5ff', fontSize:14, marginTop:1, flexShrink:0 }}></span>
                  <span style={{ color:'rgba(255,255,255,0.7)', fontSize:13, lineHeight:1.5 }}>{g}</span>
                </div>
              ))}
            </div>
          </div>
        )}

      </div>
    </motion.div>
  );
}
