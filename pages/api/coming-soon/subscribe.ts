import { NextApiRequest, NextApiResponse } from 'next';
import { Resend } from 'resend';
import { sendWelcomeEmail } from '../../../lib/newsletterEmails';

const resend = new Resend(process.env.RESEND_API_KEY);

// Adresse notifiée (domaine Resend vérifié, comme pages/api/contact.ts)
const NOTIFY_TO = 'contact@kambalhaïns.com';
const FROM = 'Kamba Lhains <commandes@kambalhaïns.com>';

/**
 * Inscription depuis l'affiche "Coming soon" :
 * valide l'email puis notifie contact@kambalhaïns.com avec un message
 * très simple contenant l'email de l'utilisateur.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ success: false, message: 'Method not allowed' });
  }

  try {
    const { email } = req.body || {};
    const clean = typeof email === 'string' ? email.trim().toLowerCase() : '';

    // Validation du format email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(clean)) {
      return res
        .status(400)
        .json({ success: false, message: "Format d'email invalide" });
    }

    // Notification très simple à la boutique
    const { error } = await resend.emails.send({
      from: FROM,
      to: [NOTIFY_TO],
      subject: 'Nouvel abonné newsletter (coming soon)',
      text: `Un utilisateur s'est abonné à la newsletter :\n\n${clean}`,
      replyTo: clean,
    });

    if (error) {
      console.error('Erreur Resend (coming-soon):', error);
      return res
        .status(500)
        .json({ success: false, message: "Erreur lors de l'envoi" });
    }

    // Email de bienvenue au visiteur (échec non bloquant :
    // la boutique a déjà été notifiée)
    const welcome = await sendWelcomeEmail(
      {
        email: clean,
        subscribedAt: new Date().toISOString(),
        status: 'active',
        source: 'coming-soon',
      },
      'fr'
    );
    if (!welcome.success) {
      console.error('Email de bienvenue non envoyé pour:', clean);
    }

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('Erreur coming-soon/subscribe:', err);
    return res
      .status(500)
      .json({ success: false, message: 'Erreur serveur' });
  }
}
