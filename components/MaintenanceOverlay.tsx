import { useEffect, useRef, useState } from 'react';
import styles from '../styles/MaintenanceOverlay.module.css';

const BYPASS_COOKIE = 'maintenance_bypass';

/**
 * Affiche l'affiche "Coming soon" en plein écran par-dessus tout le site.
 *
 * Bypass admin :
 *   - Ajouter `?maintenance=off` dans l'URL pour voir le site normal
 *     (mémorisé 30 jours via un cookie).
 *   - Ajouter `?maintenance=on` pour ré-afficher l'affiche.
 */
export default function MaintenanceOverlay() {
  const [bypassed, setBypassed] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);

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

    // Sinon, respecter le cookie existant (accès admin déjà accordé)
    const match = document.cookie.match(new RegExp(`(?:^|; )${BYPASS_COOKIE}=([^;]*)`));
    if (match) setBypassed(true);
  }, []);

  // Bloquer le scroll derrière l'affiche tant qu'elle est visible.
  // Listeners natifs non-passifs : contrairement que body.overflow (que d'autres
  // scripts de la page peuvent réécrire), preventDefault ne peut pas être contourné.
  useEffect(() => {
    if (bypassed) return;

    const block = (e: Event) => e.preventDefault();
    const events: Array<keyof WindowEventMap> = ['wheel', 'touchmove', 'mousewheel'];
    events.forEach((evt) =>
      window.addEventListener(evt, block, { passive: false })
    );
    document.body.style.overflow = 'hidden';

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, block));
      document.body.style.overflow = '';
    };
  }, [bypassed]);

  if (bypassed) return null;

  return (
    <div ref={overlayRef} className={styles.overlay} aria-label="Coming soon" role="img">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/coming-soon.jpg"
        alt="KAMBA LHAINS — Coming soon"
        className={styles.poster}
        draggable={false}
      />
    </div>
  );
}
