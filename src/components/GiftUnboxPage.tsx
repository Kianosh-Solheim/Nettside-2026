import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  auth,
  db,
  doc,
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  updateDoc,
  serverTimestamp,
  signInWithPopup,
  signOut,
  googleProvider,
  onAuthStateChanged,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  Gift,
  Lock,
  Unlock,
  Download,
  Headphones,
  BookOpen,
  LogIn,
  LogOut,
  Snowflake,
  PartyPopper,
  ArrowLeft,
  RotateCcw,
  Loader2,
  ShieldAlert,
  Smartphone,
  Monitor,
  Tablet,
} from 'lucide-react';
import { DigitalGift, GiftOccasion } from '../types/gifts';
import { formatGiftFileSize, verifyGiftPassword } from '../utils/giftCrypto';

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  color: string;
  rot: number;
  vRot: number;
  isBurst?: boolean;
}

const AmbientCelebrationCanvas: React.FC<{
  occasion: GiftOccasion;
  burstKey: number;
}> = ({ occasion, burstKey }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<AmbientParticle[]>([]);
  const lastBurstRef = useRef<number>(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // Seed gentle ambient snow or soft birthday shimmer
    const baseCount = occasion === 'christmas' ? 70 : 28;
    const palette =
      occasion === 'christmas'
        ? ['#FFFFFF', '#FEF3C7', '#FDE68A']
        : ['#FBBF24', '#FB7185', '#60A5FA', '#34D399', '#C084FC'];

    particlesRef.current = Array.from({ length: baseCount }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      vx: occasion === 'christmas' ? (Math.random() - 0.5) * 0.6 : (Math.random() - 0.5) * 0.4,
      vy: occasion === 'christmas' ? 0.6 + Math.random() * 1.1 : 0.35 + Math.random() * 0.6,
      size: occasion === 'christmas' ? 2 + Math.random() * 3.5 : 2.5 + Math.random() * 3.5,
      alpha: occasion === 'christmas' ? 0.4 + Math.random() * 0.45 : 0.25 + Math.random() * 0.3,
      color: palette[Math.floor(Math.random() * palette.length)],
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.05,
    }));

    let rafId = 0;
    const render = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      const list = particlesRef.current;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vRot;

        if (p.isBurst) {
          p.vy += 0.14;
          p.vx *= 0.99;
          p.alpha -= 0.008;
          if (p.alpha <= 0 || p.y > h + 40) {
            list.splice(i, 1);
            continue;
          }
        } else {
          if (p.y > h + 15) {
            p.y = -15;
            p.x = Math.random() * w;
          }
          if (p.x < -15) p.x = w + 15;
          if (p.x > w + 15) p.x = -15;
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.isBurst) {
          ctx.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size);
        } else if (occasion === 'christmas') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.65, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [occasion]);

  useEffect(() => {
    if (burstKey <= 0 || burstKey === lastBurstRef.current) return;
    lastBurstRef.current = burstKey;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const colors =
      occasion === 'christmas'
        ? ['#FDE047', '#F59E0B', '#EF4444', '#FFFFFF', '#34D399']
        : ['#FBBF24', '#F43F5E', '#3B82F6', '#10B981', '#A855F7'];

    const burstCount = occasion === 'birthday' ? 110 : 75;
    for (let i = 0; i < burstCount; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
      const speed = 5 + Math.random() * 9;
      particlesRef.current.push({
        x: w / 2 + (Math.random() - 0.5) * 80,
        y: h * 0.44,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 4 + Math.random() * 4.5,
        alpha: 1,
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.25,
        isBurst: true,
      });
    }
  }, [burstKey, occasion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-10"
    />
  );
};

interface GiftBoxGraphicProps {
  occasion: GiftOccasion;
  isOpened: boolean;
  onUnwrap?: () => void;
  clickable?: boolean;
}

const GiftBoxGraphic: React.FC<GiftBoxGraphicProps> = ({
  occasion,
  isOpened,
  onUnwrap,
  clickable = true,
}) => {
  const isChristmas = occasion === 'christmas';
  const boxMain = isChristmas ? '#991B1B' : '#3730A3';
  const boxDark = isChristmas ? '#7F1D1D' : '#312E81';
  const lidColor = isChristmas ? '#B91C1C' : '#4338CA';
  const ribbonMain = isChristmas ? '#F59E0B' : '#F472B6';
  const ribbonAccent = isChristmas ? '#FDE68A' : '#FDE047';

  return (
    <div
      onClick={clickable && !isOpened ? onUnwrap : undefined}
      role={clickable && !isOpened ? 'button' : undefined}
      tabIndex={clickable && !isOpened ? 0 : undefined}
      onKeyDown={
        clickable && !isOpened && onUnwrap
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onUnwrap();
              }
            }
          : undefined
      }
      aria-label={!isOpened ? 'Åpne gaveesken' : 'Åpnet gaveeske'}
      className={`relative mx-auto w-56 sm:w-64 select-none ${
        clickable && !isOpened ? 'cursor-pointer group' : ''
      }`}
    >
      {/* Subtle warm radial glow behind box */}
      <div
        className="absolute inset-x-4 bottom-2 h-28 rounded-full blur-2xl opacity-60 transition-opacity duration-500"
        style={{
          background: isChristmas
            ? 'radial-gradient(circle, rgba(251,191,36,0.45), transparent 70%)'
            : 'radial-gradient(circle, rgba(167,139,250,0.45), transparent 70%)',
        }}
      />

      {/* Animated Lid + Bow */}
      <motion.div
        animate={
          isOpened
            ? { y: -74, x: 18, rotate: 16, opacity: 0 }
            : { y: 0, x: 0, rotate: 0, opacity: 1 }
        }
        transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
        className={`relative z-20 ${
          !isOpened && clickable ? 'group-hover:-translate-y-1.5 transition-transform duration-200' : ''
        }`}
      >
        <svg viewBox="0 0 240 95" className="w-full h-auto drop-shadow-xl" aria-hidden="true">
          {/* Bow Left Loop */}
          <path
            d="M120 42 C96 10, 56 14, 70 40 C78 52, 108 46, 120 42 Z"
            fill={ribbonMain}
            stroke={ribbonAccent}
            strokeWidth="2.5"
          />
          {/* Bow Right Loop */}
          <path
            d="M120 42 C144 10, 184 14, 170 40 C162 52, 132 46, 120 42 Z"
            fill={ribbonMain}
            stroke={ribbonAccent}
            strokeWidth="2.5"
          />
          {/* Bow Center Knot */}
          <circle cx="120" cy="41" r="11" fill={ribbonAccent} stroke={ribbonMain} strokeWidth="2.5" />

          {/* Lid */}
          <rect x="16" y="46" width="208" height="38" rx="8" fill={lidColor} />
          <rect x="16" y="75" width="208" height="9" rx="3" fill={boxDark} opacity="0.55" />
          {/* Lid Ribbon */}
          <rect x="105" y="46" width="30" height="38" fill={ribbonMain} />
          <rect x="115" y="46" width="10" height="38" fill={ribbonAccent} opacity="0.55" />
        </svg>
      </motion.div>

      {/* Box Base */}
      <motion.div
        animate={isOpened ? { scale: 0.94, y: 12 } : { scale: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 -mt-3"
      >
        <svg viewBox="0 0 240 155" className="w-full h-auto drop-shadow-2xl" aria-hidden="true">
          {/* Box Body */}
          <rect x="26" y="4" width="188" height="142" rx="10" fill={boxMain} />
          {/* Inner top shadow */}
          <rect x="26" y="4" width="188" height="16" fill={boxDark} opacity="0.7" />
          {/* Vertical Ribbon */}
          <rect x="105" y="4" width="30" height="142" fill={ribbonMain} />
          <rect x="115" y="4" width="10" height="142" fill={ribbonAccent} opacity="0.55" />
          {/* Horizontal Ribbon */}
          <rect x="26" y="62" width="188" height="22" fill={ribbonMain} opacity="0.92" />
          <rect x="26" y="69" width="188" height="7" fill={ribbonAccent} opacity="0.45" />
          {/* Gift Tag Badge */}
          <g transform="translate(152, 46) rotate(8)">
            <rect x="0" y="0" width="46" height="28" rx="5" fill="#FFFBEB" stroke={ribbonMain} strokeWidth="2" />
            <circle cx="8" cy="14" r="2.5" fill={ribbonMain} />
            <line x1="15" y1="10" x2="39" y2="10" stroke="#78350F" strokeWidth="2" strokeLinecap="round" />
            <line x1="15" y1="18" x2="33" y2="18" stroke="#78350F" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
          </g>
        </svg>
      </motion.div>
    </div>
  );
};

export default function GiftUnboxPage() {
  const { giftId } = useParams<{ giftId?: string }>();
  const navigate = useNavigate();

  const [user, setUser] = useState<any>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);

  const [gift, setGift] = useState<DigitalGift | null>(null);
  const [userGifts, setUserGifts] = useState<DigitalGift[]>([]);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  // Password gate
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordUnlocked, setPasswordUnlocked] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [verifyingPassword, setVerifyingPassword] = useState(false);

  // Unboxing animation state
  const [boxStage, setBoxStage] = useState<'wrapped' | 'opened'>('wrapped');
  const [burstKey, setBurstKey] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [coverImgFailed, setCoverImgFailed] = useState(false);

  const isAdmin =
    user?.email === 'kianoshsolheim@gmail.com' || user?.email === 'kianosh@solheim.online';

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Load single gift if giftId is in URL, or user's gifts list on /gifts
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setAccessDenied(false);

    if (giftId) {
      const refDoc = doc(db, 'digital_gifts', giftId);
      const unsub = onSnapshot(
        refDoc,
        (snap) => {
          if (snap.exists()) {
            const loaded = { id: snap.id, ...(snap.data() as Omit<DigitalGift, 'id'>) };
            setGift(loaded);
            if (!loaded.hasPassword) {
              setPasswordUnlocked(true);
            }
          } else {
            setGift(null);
          }
          setLoading(false);
        },
        (err) => {
          console.warn('Gift read denied or failed:', err);
          setAccessDenied(true);
          setLoading(false);
        }
      );
      return () => unsub();
    } else {
      const q = isAdmin
        ? query(collection(db, 'digital_gifts'), orderBy('createdAt', 'desc'))
        : query(collection(db, 'digital_gifts'), where('recipientUid', '==', user.uid));
      const unsub = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DigitalGift, 'id'>),
          }));
          setUserGifts(items);
          setLoading(false);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'digital_gifts', true);
          setLoading(false);
        }
      );
      return () => unsub();
    }
  }, [authReady, user, giftId, isAdmin]);

  const handleGoogleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Google sign in error:', err);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gift) return;
    setVerifyingPassword(true);
    setPasswordError(null);
    try {
      const ok = await verifyGiftPassword(passwordInput, gift.passwordSalt, gift.passwordHash);
      if (ok) {
        setPasswordUnlocked(true);
      } else {
        setPasswordError('Feil gavepassord. Prøv igjen.');
      }
    } finally {
      setVerifyingPassword(false);
    }
  };

  const handleUnwrap = useCallback(async () => {
    if (!gift || boxStage === 'opened') return;
    setBoxStage('opened');
    setBurstKey((k) => k + 1);

    // Mark openedAt on recipient's first unwrap (avoid marking during Admin preview for another person)
    const isRecipientSelf = user && user.uid === gift.recipientUid;
    if (isRecipientSelf && !gift.openedAt) {
      try {
        await updateDoc(doc(db, 'digital_gifts', gift.id), {
          openedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Could not update openedAt:', err);
      }
    }
  }, [gift, boxStage, user]);

  const handleDownloadEpub = async () => {
    if (!gift?.epubUrl) return;
    setDownloading(true);
    const desiredName =
      gift.fileName ||
      `${gift.title.replace(/[^a-zA-Z0-9æøåÆØÅ _-]/g, '').trim() || 'lydbok'}.epub`;

    try {
      const res = await fetch(gift.epubUrl);
      if (!res.ok) throw new Error('Direct blob download unavailable');
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = desiredName.endsWith('.epub') ? desiredName : `${desiredName}.epub`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    } catch {
      // Fallback for external links without CORS headers
      const link = document.createElement('a');
      link.href = gift.epubUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.download = desiredName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloading(false);
    }
  };

  const activeOccasion: GiftOccasion = gift?.occasion || 'christmas';
  const isChristmas = activeOccasion === 'christmas';

  // Occasion-aware full-stage background & surface styling
  const stageContainerClass = isChristmas
    ? 'bg-gradient-to-b from-[#1a0e12] via-[#241218] to-[#121613] text-[#f6efe4]'
    : 'bg-gradient-to-b from-[#111834] via-[#1c2349] to-[#14172b] text-[#f5f7ff]';

  const cardSurfaceClass = isChristmas
    ? 'bg-[#231418]/90 border-[#f59e0b]/25 text-[#f6efe4]'
    : 'bg-[#192042]/90 border-[#818cf8]/30 text-[#f5f7ff]';

  const accentBadgeText = isChristmas ? 'text-amber-300' : 'text-pink-300';
  const primaryBtnClass = isChristmas
    ? 'bg-amber-400 text-[#1a0e12] hover:bg-amber-300'
    : 'bg-amber-300 text-[#111834] hover:bg-amber-200';

  // 1. Loading
  if (!authReady || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-paper text-ink">
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={32} className="animate-spin text-accent" />
          <p className="text-xs text-ink/55">Laster gaven...</p>
        </div>
      </div>
    );
  }

  // 2. Google Login Gate
  if (!user) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#1a0e12] via-[#211318] to-[#121613] text-[#f6efe4] flex items-center justify-center px-4 py-16">
        <AmbientCelebrationCanvas occasion="christmas" burstKey={0} />
        <div className="relative z-20 max-w-md w-full rounded-3xl border border-amber-300/20 bg-[#231418]/90 p-8 text-center space-y-6 shadow-2xl">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-red-800/60 border border-amber-300/30 flex items-center justify-center text-amber-300">
            <Gift size={30} />
          </div>
          <div className="space-y-2">
            <p className="text-xs text-amber-300/80 font-medium">Digital gavelevering</p>
            <h1 className="text-3xl font-serif font-semibold">Logg inn for å åpne gaven</h1>
            <p className="text-sm text-[#f6efe4]/70 leading-relaxed">
              Denne gavesiden er personlig og beskyttet. Logg inn med Google-kontoen din for å bekrefte at du er riktig mottaker.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGoogleSignIn}
            className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl bg-amber-400 text-[#1a0e12] font-semibold text-sm hover:bg-amber-300 transition-colors cursor-pointer"
          >
            <LogIn size={18} />
            <span>Logg inn med Google</span>
          </button>
        </div>
      </div>
    );
  }

  // 3. /gifts directory view (if navigated without a specific giftId)
  if (!giftId) {
    return (
      <div className="min-h-screen bg-paper text-ink py-14 px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-ink/10">
            <div className="space-y-1">
              <div className="text-xs text-ink/55">
                Innlogget som {user.displayName || user.email}
              </div>
              <h1 className="text-3xl sm:text-4xl font-serif font-semibold">Dine digitale gaver</h1>
            </div>
            <Link
              to={`/user/${user.uid}`}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface border border-ink/10 text-xs font-semibold text-ink hover:border-accent"
            >
              <ArrowLeft size={14} />
              <span>Til min side</span>
            </Link>
          </div>

          {userGifts.length === 0 ? (
            <div className="py-20 text-center rounded-3xl border border-dashed border-ink/15 bg-surface/50 space-y-3">
              <Gift size={36} className="mx-auto text-ink/30" />
              <p className="text-base font-serif text-ink/75">Ingen gaver her ennå</p>
              <p className="text-xs text-ink/50">
                Når noen sender deg en digital gave, vil den dukke opp både her og på din personlige side.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {userGifts.map((item) => {
                const isMasked = item.hasPassword && !item.openedAt && !isAdmin;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(`/gift/${item.id}`)}
                    className={`p-6 rounded-3xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-5 ${
                      item.occasion === 'christmas'
                        ? 'bg-gradient-to-br from-[#2b1419] to-[#1a1214] border-amber-400/25 text-[#f6efe4] hover:border-amber-300/60'
                        : 'bg-gradient-to-br from-[#192045] to-[#12162e] border-indigo-400/30 text-[#f5f7ff] hover:border-amber-300/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs opacity-80">
                        {item.occasion === 'christmas' ? (
                          <Snowflake size={15} className="text-amber-300" />
                        ) : (
                          <PartyPopper size={15} className="text-pink-300" />
                        )}
                        <span>{item.occasion === 'christmas' ? 'Julegave' : 'Bursdagsgave'}</span>
                        <span aria-hidden="true">·</span>
                        <span>Fra {item.senderName}</span>
                      </div>
                      {item.hasPassword && <Lock size={14} className="text-amber-300 shrink-0" />}
                    </div>

                    <div>
                      <h2 className="text-2xl font-serif font-semibold">
                        {isMasked ? 'En hemmelig gave venter på deg' : item.title}
                      </h2>
                      <p className="text-xs opacity-70 mt-1">
                        {isMasked
                          ? 'Krever gavepassord for å åpne'
                          : `${item.author} · EPUB med Media Overlay`}
                      </p>
                    </div>

                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-300">
                      <Gift size={15} />
                      <span>{item.openedAt ? 'Åpne gave igjen' : 'Pakk opp gaven'}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 4. Unauthorized / Wrong Google Account / Not Found
  if (accessDenied || !gift) {
    return (
      <div className="min-h-screen bg-paper text-ink flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full rounded-3xl bg-surface border border-ink/10 p-8 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/10 text-red-600 flex items-center justify-center">
            <ShieldAlert size={28} />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-serif font-semibold">
              {accessDenied ? 'Ingen tilgang til denne gaven' : 'Fant ikke gaven'}
            </h1>
            <p className="text-sm text-ink/65 leading-relaxed">
              {accessDenied
                ? `Du er logget inn som ${user.email}, som ikke står som mottaker av denne gaven.`
                : 'Lenken er ugyldig eller gaven er fjernet.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={async () => {
                await signOut(auth);
                await signInWithPopup(auth, googleProvider);
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-accent text-white text-xs font-semibold cursor-pointer"
            >
              <LogOut size={14} />
              <span>Bytt Google-konto</span>
            </button>
            <Link
              to={`/user/${user.uid}`}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-ink/15 text-xs font-semibold text-ink"
            >
              <span>Til min side</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // 5. Optional Password Gate
  if (gift.hasPassword && !passwordUnlocked) {
    return (
      <div className={`min-h-screen relative overflow-hidden flex items-center justify-center px-4 py-16 ${stageContainerClass}`}>
        <AmbientCelebrationCanvas occasion={activeOccasion} burstKey={0} />
        <div className={`relative z-20 max-w-md w-full rounded-3xl border p-8 space-y-6 shadow-2xl ${cardSurfaceClass}`}>
          <div className="flex items-center justify-between text-xs opacity-75">
            <span className={`inline-flex items-center gap-1.5 font-medium ${accentBadgeText}`}>
              {isChristmas ? <Snowflake size={14} /> : <PartyPopper size={14} />}
              <span>{isChristmas ? 'Julegave' : 'Bursdagsgave'}</span>
            </span>
            <span>Fra {gift.senderName}</span>
          </div>

          <div className="text-center space-y-3">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center">
              <Lock size={28} className="text-amber-300" />
            </div>
            <h1 className="text-3xl font-serif font-semibold">
              Hei, {gift.recipientName}!
            </h1>
            <p className="text-sm opacity-75 leading-relaxed">
              Denne gaven er låst med et eget gavepassord. Skriv inn passordet du har fått for å se hva som skjuler seg i esken.
            </p>
          </div>

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold opacity-80">Gavepassord</label>
              <input
                type="password"
                required
                autoFocus
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  setPasswordError(null);
                }}
                placeholder="Skriv inn passord..."
                className="w-full px-4 py-3 rounded-xl bg-black/25 border border-white/20 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-amber-300"
              />
              {passwordError && (
                <p className="text-xs text-red-300 font-medium">{passwordError}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={verifyingPassword}
              className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl font-semibold text-sm transition-colors cursor-pointer ${primaryBtnClass}`}
            >
              {verifyingPassword ? <Loader2 size={16} className="animate-spin" /> : <Unlock size={16} />}
              <span>Lås opp gaven</span>
            </button>
          </form>

          {isAdmin && (
            <div className="pt-2 border-t border-white/10 text-center">
              <button
                type="button"
                onClick={() => setPasswordUnlocked(true)}
                className="text-xs opacity-60 hover:opacity-100 underline cursor-pointer"
              >
                Admin-forhåndsvisning: Hopp over passord
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 6. Main Gift Unboxing & Audiobook Download Stage
  return (
    <div className={`min-h-screen relative overflow-hidden py-12 px-4 sm:px-6 lg:px-8 ${stageContainerClass}`}>
      <AmbientCelebrationCanvas occasion={activeOccasion} burstKey={burstKey} />

      <div className="relative z-20 max-w-4xl mx-auto space-y-8">
        {/* Top Bar inside Stage */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <Link
            to={`/user/${user.uid}`}
            className="inline-flex items-center gap-1.5 opacity-75 hover:opacity-100 transition-opacity"
          >
            <ArrowLeft size={14} />
            <span>Tilbake til din side</span>
          </Link>

          <div className="flex items-center gap-3 opacity-80">
            <span className={`inline-flex items-center gap-1.5 font-medium ${accentBadgeText}`}>
              {isChristmas ? <Snowflake size={14} /> : <PartyPopper size={14} />}
              <span>{isChristmas ? 'God jul' : 'Gratulerer med dagen'}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>Til {gift.recipientName}</span>
            {isAdmin && user.uid !== gift.recipientUid && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300 font-semibold">Admin-visning</span>
              </>
            )}
          </div>
        </div>

        {/* Wrapped vs Opened Interactive Centerpiece */}
        <AnimatePresence mode="wait">
          {boxStage === 'wrapped' ? (
            <motion.div
              key="wrapped-stage"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.35 }}
              className={`rounded-3xl border p-8 sm:p-12 text-center space-y-8 shadow-2xl ${cardSurfaceClass}`}
            >
              <div className="space-y-2 max-w-lg mx-auto">
                <p className={`text-xs font-semibold ${accentBadgeText}`}>
                  {isChristmas ? 'Julegave fra ' : 'Bursdagsgave fra '}
                  {gift.senderName}
                </p>
                <h1 className="text-3xl sm:text-5xl font-serif font-semibold tracking-tight text-balance">
                  {isChristmas
                    ? `En julegave til deg, ${gift.recipientName}`
                    : `En bursdagsgave til deg, ${gift.recipientName}`}
                </h1>
                <p className="text-sm opacity-75">
                  Trykk på gaveesken eller knappen under for å pakke opp gaven din.
                </p>
              </div>

              <div className="py-2">
                <GiftBoxGraphic
                  occasion={activeOccasion}
                  isOpened={false}
                  onUnwrap={handleUnwrap}
                  clickable={true}
                />
              </div>

              <div className="flex flex-col items-center gap-3">
                <button
                  type="button"
                  onClick={handleUnwrap}
                  className={`inline-flex items-center gap-2.5 px-8 py-4 rounded-2xl text-sm font-semibold shadow-xl transition-transform active:scale-95 cursor-pointer ${primaryBtnClass}`}
                >
                  <Gift size={18} />
                  <span>Åpne gaven</span>
                </button>
                {gift.openedAt && (
                  <span className="text-xs opacity-55">
                    Du har åpnet denne gaven tidligere — trykk for å åpne igjen
                  </span>
                )}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="opened-stage"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="space-y-8"
            >
              {/* Open Box + Rising Audiobook Hero Card */}
              <div className={`rounded-3xl border p-6 sm:p-10 shadow-2xl space-y-8 ${cardSurfaceClass}`}>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
                  {/* Left: Open Gift Box + Cover Rising */}
                  <div className="md:col-span-5 flex flex-col items-center space-y-4">
                    <motion.div
                      initial={{ y: 56, scale: 0.72, opacity: 0 }}
                      animate={{ y: 0, scale: 1, opacity: 1 }}
                      transition={{ duration: 0.7, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
                      className="relative z-30 w-44 sm:w-52 aspect-[2/3] rounded-2xl overflow-hidden shadow-2xl border border-white/20 bg-black/30"
                    >
                      {gift.coverImageUrl && !coverImgFailed ? (
                        <img
                          src={gift.coverImageUrl}
                          alt={gift.title}
                          referrerPolicy="no-referrer"
                          onError={() => setCoverImgFailed(true)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div
                          className={`w-full h-full p-5 flex flex-col justify-between text-left ${
                            isChristmas
                              ? 'bg-gradient-to-br from-[#7f1d1d] via-[#450a0a] to-[#1c1917]'
                              : 'bg-gradient-to-br from-[#3730a3] via-[#1e1b4b] to-[#0f172a]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider opacity-75">
                            <span>Lydbok</span>
                            <Headphones size={14} className="text-amber-300" />
                          </div>
                          <div className="space-y-1.5">
                            <div className="text-xl font-serif font-semibold leading-tight text-amber-100">
                              {gift.title}
                            </div>
                            <div className="text-xs text-amber-200/75">{gift.author}</div>
                          </div>
                          <div className="text-[10px] opacity-65 border-t border-white/15 pt-2">
                            EPUB3 · Media Overlay
                          </div>
                        </div>
                      )}
                    </motion.div>

                    {/* Open gift box base peeking right underneath */}
                    <div className="-mt-12 scale-75 opacity-90 pointer-events-none">
                      <GiftBoxGraphic occasion={activeOccasion} isOpened={true} clickable={false} />
                    </div>
                  </div>

                  {/* Right: Greeting, Book Info, Download CTA */}
                  <motion.div
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.25 }}
                    className="md:col-span-7 space-y-6"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs opacity-80">
                        <span className={`font-semibold ${accentBadgeText}`}>
                          {isChristmas ? 'God jul!' : 'Gratulerer med dagen!'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Lydbok (EPUB med Media Overlay)</span>
                        {gift.fileSizeBytes ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatGiftFileSize(gift.fileSizeBytes)}
                            </span>
                          </>
                        ) : null}
                      </div>

                      <h1 className="text-3xl sm:text-4xl font-serif font-semibold leading-tight text-balance">
                        {gift.title}
                      </h1>

                      <p className="text-sm opacity-80">
                        Av <span className="font-semibold">{gift.author}</span>
                        {gift.narrator ? ` · Innleser: ${gift.narrator}` : ''}
                      </p>
                    </div>

                    {/* Personal Greeting Card */}
                    {gift.message && (
                      <div className="p-5 rounded-2xl bg-black/20 border border-white/10 space-y-2">
                        <p className="text-sm sm:text-base leading-relaxed whitespace-pre-line opacity-95">
                          {gift.message}
                        </p>
                        <p className={`text-xs font-serif italic ${accentBadgeText}`}>
                          — {gift.senderName}
                        </p>
                      </div>
                    )}

                    {/* Download & Replay Controls */}
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={handleDownloadEpub}
                        disabled={downloading}
                        className={`inline-flex items-center gap-2.5 px-6 py-3.5 rounded-2xl text-sm font-semibold shadow-lg transition-transform active:scale-95 cursor-pointer ${primaryBtnClass}`}
                      >
                        {downloading ? (
                          <Loader2 size={18} className="animate-spin" />
                        ) : (
                          <Download size={18} />
                        )}
                        <span>
                          {downloading ? 'Klargjør nedlasting...' : 'Last ned lydbok (.epub)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setBoxStage('wrapped')}
                        className="inline-flex items-center gap-2 px-4 py-3.5 rounded-2xl border border-white/15 bg-white/5 text-xs font-semibold hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        <RotateCcw size={14} />
                        <span>Pakk inn igjen</span>
                      </button>
                    </div>

                    {gift.fileName && (
                      <p className="text-xs opacity-55 font-mono">
                        Fil: {gift.fileName}
                      </p>
                    )}
                  </motion.div>
                </div>
              </div>

              {/* EPUB Media Overlay Listening Guide */}
              <motion.section
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.4 }}
                className={`rounded-3xl border p-6 sm:p-8 space-y-5 ${cardSurfaceClass}`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold opacity-80">
                    <BookOpen size={14} className={accentBadgeText} />
                    <span>Slik åpner du EPUB med Media Overlay</span>
                  </div>
                  <p className="text-sm opacity-75 leading-relaxed">
                    Denne filen inneholder både bokteksten og synkronisert opplesning (EPUB3 Media Overlay). Velg en leser som støtter opplesing for å lytte og lese samtidig:
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div className="p-4 rounded-2xl bg-black/20 border border-white/10 space-y-1.5">
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <Smartphone size={15} className={accentBadgeText} />
                      <span>iPhone / iPad / Mac</span>
                    </div>
                    <p className="opacity-75 leading-relaxed">
                      Åpne den nedlastede <code className="font-mono">.epub</code>-filen i <strong>Apple Books</strong> (Bøker). Trykk på hodetelefon-/lydikonet for å starte synkronisert opplesning.
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-black/20 border border-white/10 space-y-1.5">
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <Tablet size={15} className={accentBadgeText} />
                      <span>Android</span>
                    </div>
                    <p className="opacity-75 leading-relaxed">
                      Bruk <strong>Colibrio Reader</strong>, <strong>Reasily</strong> eller <strong>BookFusion</strong> fra Google Play — alle støtter EPUB3 med innebygd lydspor.
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-black/20 border border-white/10 space-y-1.5">
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <Monitor size={15} className={accentBadgeText} />
                      <span>Windows / Mac / Linux</span>
                    </div>
                    <p className="opacity-75 leading-relaxed">
                      Last ned gratisappen <strong>Thorium Reader</strong> for full støtte for Media Overlay, tekstmarkering og justerbar avspillingshastighet.
                    </p>
                  </div>
                </div>
              </motion.section>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
