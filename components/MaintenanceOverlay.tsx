import { useCallback, useEffect, useRef, useState } from 'react';
import styles from '../styles/MaintenanceOverlay.module.css';

const BYPASS_COOKIE = 'maintenance_bypass';

// Dimensions natives du poster public/images/coming-soon.jpg
// (servies de repli si l'image n'est pas encore chargée)
const POSTER_W = 1300;
const POSTER_H = 1600;

// Cache-busting : incrémenter la version quand le poster change,
// pour forcer le rechargement chez tous les visiteurs.
const POSTER_SRC = '/images/coming-soon.jpg?v=2';

interface PaintedRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Rectangle réellement peint par l'image dans le viewport,
 * selon object-fit (contain sur desktop, cover sur mobile).
 */
function computePaintedRect(fit: string, nw: number, nh: number): PaintedRect {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const ir = nh / nw;
  const vr = vh / vw;
  let width: number;
  let height: number;
  if (fit === 'contain') {
    if (ir > vr) {
      height = vh;
      width = vh / ir;
    } else {
      width = vw;
      height = vw * ir;
    }
  } else {
    // cover
    if (ir > vr) {
      width = vw;
      height = vw * ir;
    } else {
      height = vh;
      width = vh / ir;
    }
  }
  return {
    left: (vw - width) / 2,
    top: (vh - height) / 2,
    width,
    height,
  };
}

/**
 * Affiche l'affiche "Coming soon" en plein écran par-dessus tout le site,
 * avec un champ email fonctionnel aligné sur la rangée du poster.
 *
 * Bypass admin :
 *   - `?maintenance=off` pour voir le site normal (cookie 30 jours)
 *   - `?maintenance=on` pour ré-afficher l'affiche
 */
export default function MaintenanceOverlay() {
  const [bypassed, setBypassed] = useState(false);
  const [rect, setRect] = useState<PaintedRect | null>(null);
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');

  const imgRef = useRef<HTMLImageElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const flag = params.get('maintenance');

    if (flag === 'off') {
      document.cookie = `${BYPASS_COOKIE}=1; path=/; max-age=2592000; samesite=lax`;
      setBypassed(true);
      return;
    }

    if (flag === 'on') {
      document.cookie = `${BYPASS_COOKIE}=; path=/; max-age=0`;
      setBypassed(false);
      return;
    }

    const match = document.cookie.match(new RegExp(`(?:^|; )${BYPASS_COOKIE}=([^;]*)`));
    if (match) setBypassed(true);
  }, []);

  // Mesurer le rectangle peint du poster (et le re-mesurer au resize).
  // Utilise la taille RÉELLE de l'image chargée — robuste même si le
  // fichier change de dimensions.
  const measure = useCallback(() => {
    const img = imgRef.current;
    if (!img) return;
    const nw = img.naturalWidth || POSTER_W;
    const nh = img.naturalHeight || POSTER_H;
    const fit = getComputedStyle(img).objectFit;
    setRect(computePaintedRect(fit, nw, nh));
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
  }, [measure, bypassed]);

  // Bloquer le scroll derrière l'affiche tant qu'elle est visible.
  // Listeners natifs non-passifs : preventDefault ne peut pas être contourné.
  useEffect(() => {
    if (bypassed) return;

    const block = (e: Event) => e.preventDefault();
    const events: Array<keyof WindowEventMap> = ['wheel', 'touchmove'];
    events.forEach((evt) =>
      window.addEventListener(evt, block, { passive: false })
    );
    document.body.style.overflow = 'hidden';

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, block));
      document.body.style.overflow = '';
    };
  }, [bypassed]);

  // Adapter la largeur (puis la taille) du champ pour voir l'email entier
  useEffect(() => {
    const input = inputRef.current;
    const span = measureRef.current;
    if (!input || !span) return;

    const form = input.closest('form');
    if (!form) return;

    const cs = getComputedStyle(input);
    const base = parseFloat(cs.fontSize) || 14;

    // Mesurer le texte (email saisi ou placeholder) à l'échelle de base
    span.textContent = (email || input.placeholder).toLowerCase();
    const needed = span.offsetWidth + base * 1.6; // + curseur et aération

    // Espace disponible dans la rangée : formulaire moins les autres éléments
    const gap = parseFloat(getComputedStyle(form).columnGap || getComputedStyle(form).gap || '0') || 0;
    const label = form.children[0] as HTMLElement;
    const row = input.parentElement as HTMLElement;
    const btn = form.lastElementChild as HTMLElement;

    const othersWithLabel = () =>
      (label && label.offsetParent !== null ? label.offsetWidth : 0) +
      (btn?.offsetWidth || 0) +
      (row.offsetWidth - input.offsetWidth) + gap * 3;

    let avail = Math.max(80, form.clientWidth - othersWithLabel());

    // Si l'email ne tient pas et que le libellé est visible :
    // l'effacer pour donner toute la place au champ.
    if (needed > avail && label && label.offsetParent !== null) {
      label.style.display = 'none';
      avail = Math.max(80, form.clientWidth - othersWithLabel());
    } else if (needed <= avail && label) {
      label.style.display = '';
    }

    if (needed <= avail) {
      input.style.width = needed + 'px';
      input.style.fontSize = '';
    } else {
      // Trop long pour la place : on rétrécit la police pour tout montrer
      input.style.width = avail + 'px';
      input.style.fontSize = Math.max(9, base * (avail / needed)) + 'px';
    }
  }, [email, rect, status]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (status === 'sending') return;

    const clean = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setStatus('error');
      return;
    }

    setStatus('sending');
    try {
      const res = await fetch('/api/coming-soon/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: clean }),
      });
      const data = await res.json();
      setStatus(data.success ? 'done' : 'error');
    } catch {
      setStatus('error');
    }
  };

  // Positionnement du titre [KL/27] CHRYSALIDE (en % du rectangle peint).
  const titleStyle: React.CSSProperties = rect
    ? {
        left: rect.left + rect.width * 0.37,
        top: rect.top + rect.height * 0.625,
        width: rect.width * 0.26,
        height: rect.height * 0.05,
        fontSize: Math.max(10, rect.height * 0.0155),
      }
    : { visibility: 'hidden' };

  // Positionnement de la ligne légale (en % du rectangle peint), plus petite.
  const legalStyle: React.CSSProperties = rect
    ? {
        left: rect.left + rect.width * 0.2,
        top: rect.top + rect.height * 0.758,
        width: rect.width * 0.6,
        height: rect.height * 0.024,
        fontSize: Math.max(9, Math.min(rect.height * 0.0105, rect.width * 0.0138)),
      }
    : { visibility: 'hidden' };

  if (bypassed) return null;

  // Positionnement de la rangée interactive (en % du rectangle peint).
  // Bande volontairement généreuse : elle couvre toute la rangée fixe du
  // poster (18% → 82% en x, centrée à 50%) pour masquer le texte grillé.
  const rowStyle: React.CSSProperties = rect
    ? {
        left: rect.left + rect.width * 0.18,
        top: rect.top + rect.height * 0.695,
        width: rect.width * 0.64,
        height: rect.height * 0.06,
        fontSize: Math.max(11, rect.height * 0.0155),
      }
    : { visibility: 'hidden' };

  return (
    <div className={styles.overlay} aria-label="Coming soon" role="img">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={POSTER_SRC}
        alt="KAMBA LHAINS — Coming soon"
        className={styles.poster}
        onLoad={measure}
        draggable={false}
      />

      {/* Titre de collection : texte fixe du poster remplacé par du HTML
          dans la police du site */}
      <div className={styles.titleBand} style={titleStyle}>
        <span className={styles.titleText}>[KL/27] CHRYSALIDE</span>
      </div>

      {/* Ligne légale : texte fixe du poster remplacé par du HTML,
          même style que la rangée email mais plus petit et atténué */}
      <div className={styles.legalBand} style={legalStyle}>
        <span className={styles.legalText}>
          JOIN = YOU AGREE TO RECEIVE OUR EMAILS. UNSUBSCRIBE ANYTIME.
        </span>
      </div>

      {/* Rangée email : bande noire masquant le texte fixe du poster,
          remplacée par un vrai champ + bouton */}
      <div className={styles.emailBand} style={rowStyle}>
        {status === 'done' ? (
          <span className={styles.submitted}>SUBMITTED</span>
        ) : (
          <form className={styles.emailForm} onSubmit={submit} noValidate>
            <span className={styles.emailLabel}>JOIN THE LIST</span>
            <span className={styles.emailRow}>
              <span className={styles.bracket} aria-hidden="true">[</span>
              <input
                ref={inputRef}
                type="email"
                className={styles.emailInput}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (status === 'error') setStatus('idle');
                }}
                placeholder="EMAIL ADDRESS"
                aria-label="Adresse email"
                autoComplete="email"
                inputMode="email"
                maxLength={254}
                disabled={status === 'sending'}
              />
              <span className={styles.bracket} aria-hidden="true">]</span>
            </span>
            <button
              type="submit"
              className={styles.submitBtn}
              disabled={status === 'sending'}
            >
              {status === 'sending' ? 'SENDING…' : 'SUBMIT'}
            </button>
          </form>
        )}
        {status === 'error' && (
          <span className={styles.errorMsg}>INVALID EMAIL — TRY AGAIN</span>
        )}

        {/* Span de mesure invisible : même police que le champ, sert à
            calculer la largeur nécessaire pour afficher l'email entier */}
        <span ref={measureRef} className={styles.measure} aria-hidden="true">
          {email || 'email address'}
        </span>
      </div>
    </div>
  );
}
