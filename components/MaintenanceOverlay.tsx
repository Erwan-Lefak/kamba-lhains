import { useEffect, useRef, useState } from 'react';
import styles from '../styles/MaintenanceOverlay.module.css';

const BYPASS_COOKIE = 'maintenance_bypass';

// Cache-busting : incrémenter la version quand un poster change,
// pour forcer le rechargement chez tous les visiteurs.
// Desktop/tablette : version rognée de 130px en haut. Mobile : original.
const POSTER_SRC_DESKTOP = '/images/coming-soon-desktop.jpg?v=5';
const POSTER_SRC_MOBILE = '/images/coming-soon.jpg?v=2';

/**
 * Affiche l'affiche "Coming soon" PLEINE LARGEUR par-dessus tout le site,
 * avec un champ email fonctionnel aligné sur la rangée du poster.
 * Si l'affiche est plus haute que l'écran, on fait défiler dans l'overlay.
 *
 * Bypass admin :
 *   - `?maintenance=off` pour voir le site normal (cookie 30 jours)
 *   - `?maintenance=on` pour ré-afficher l'affiche
 */
export default function MaintenanceOverlay() {
  const [bypassed, setBypassed] = useState(false);
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [arrowHidden, setArrowHidden] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const formWrapRef = useRef<HTMLDivElement>(null);
  const textZoneRef = useRef<HTMLDivElement>(null);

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

  // Empêcher la page en dessous de défiler ; l'overlay défile lui-même
  // pour révéler l'affiche entière quand elle dépasse l'écran.
  useEffect(() => {
    if (bypassed) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [bypassed]);

  // Adapter la largeur (puis la taille) du champ pour voir l'email entier
  useEffect(() => {
    const input = inputRef.current;
    const span = measureRef.current;
    if (!input || !span) return;

    const form = input.closest('form');
    if (!form) return;

    // Échelle de référence : la police de la bande (jamais rétrécie)
    const base = parseFloat(getComputedStyle(span).fontSize) || 14;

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
  }, [email, status]);

  // Flèche : défiler l'overlay jusqu'à ce que la rangée email soit
  // parfaitement centrée verticalement, puis focus du champ
  const scrollToEmail = () => {
    formWrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    inputRef.current?.focus({ preventScroll: true });
  };

  // Masquer la flèche dès que la zone de textes devient visible à
  // l'écran (fondu 1s), la faire réapparaître quand on remonte
  useEffect(() => {
    if (bypassed) return;
    const overlayEl = document.querySelector('[aria-label="Coming soon"]');
    const zone = textZoneRef.current;
    if (!overlayEl || !zone) return;

    let raf = 0;
    const check = () => {
      raf = 0;
      const r = zone.getBoundingClientRect();
      const inView = r.top < window.innerHeight && r.bottom > 0;
      setArrowHidden(inView);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };

    overlayEl.addEventListener('scroll', onScroll, { passive: true });
    check();
    return () => {
      overlayEl.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [bypassed]);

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

  if (bypassed) return null;

  return (
    <div className={styles.overlay} aria-label="Coming soon">
      <div className={styles.posterWrap}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <picture>
          {/* Desktop : poster rogné de 20px en haut */}
          <source media="(min-width: 769px)" srcSet={POSTER_SRC_DESKTOP} />
          <img
            src={POSTER_SRC_MOBILE}
            alt="KAMBA LHAINS — Coming soon"
            className={styles.poster}
            draggable={false}
          />
        </picture>

        {/* Zone de textes : bande noire unique couvrant les textes fixe du
            poster, remplacés par du HTML dans la police du site,
            avec un espacement vertical resserré */}
        <div className={styles.textZone} ref={textZoneRef}>
          <span className={styles.titleText}>[KL/27] CHRYSALIDE</span>

          <div className={styles.formWrap} ref={formWrapRef}>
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

          <span className={styles.legalText}>
            JOIN = YOU AGREE TO RECEIVE OUR EMAILS. UNSUBSCRIBE ANYTIME.
          </span>
        </div>
      </div>

      {/* Flèche vers le bas clignotante (ordi/tablette) :
          amène la rangée email au centre de l'écran */}
      <button
        type="button"
        className={`${styles.scrollArrow} ${arrowHidden ? styles.arrowHidden : ''}`}
        onClick={scrollToEmail}
        aria-label="Aller à l'inscription email"
      >
        <span className={styles.arrowIcon}>
          <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path
              d="M12 4v14m0 0l-6-6m6 6l6-6"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>
    </div>
  );
}
