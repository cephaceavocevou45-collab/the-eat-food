import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Bike, Check, Clock3, Heart, MapPin, ShieldCheck, Truck, Utensils, X } from 'lucide-react';
import { apiRequest, submitForm } from './api.js';

const deliveryZones = [
  { name: 'Zone A', standard: 500, express: 800 },
  { name: 'Zone B', standard: 800, express: 1000 },
  { name: 'Zone C', standard: 1000, express: 1300 },
  { name: 'Zone D', standard: 1200, express: 1500 },
  { name: 'Zone E', standard: 1500, express: 2000 },
];
const money = (amount) => `${new Intl.NumberFormat('fr-FR').format(amount)} FCFA`;
const PageShell = ({ eyebrow, title, sub, children }) => <main className="inner-page"><div className="container"><div className="page-intro"><div className="eyebrow"><span className="eyebrow-line" /> {eyebrow}</div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children}</div></main>;
const WebsiteTrap = () => <input name="website" tabIndex="-1" autoComplete="off" aria-hidden="true" className="website-trap" />;
const FormFeedback = ({ error, success }) => <>{error && <p className="form-feedback form-feedback-error" role="alert">{error}</p>}{success && <p className="form-feedback form-feedback-success" role="status">{success}</p>}</>;

export function Checkout({ cart, total, clear }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [zone, setZone] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState('standard');
  const deliveryFee = deliveryZones.find((item) => item.name === zone)?.[deliveryMethod] || 0;
  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const formData = new FormData(event.currentTarget);
      const result = await apiRequest('/api/orders', {
        customerName: formData.get('customerName'),
        customerEmail: formData.get('customerEmail'),
        customerPhone: formData.get('customerPhone'),
        zone: formData.get('zone'),
        deliveryMethod: formData.get('deliveryMethod'),
        deliveryAddress: formData.get('deliveryAddress'),
        deliveryInstructions: formData.get('deliveryInstructions'),
        items: cart.map((item) => ({ id: item.id, quantity: item.qty })),
      });
      window.location.assign(result.checkoutUrl);
    } catch (submitError) {
      setError(submitError.message);
      setBusy(false);
    }
  };
  return <PageShell eyebrow="DERNIÈRE ÉTAPE" title="Finaliser ma commande" sub="Vos coordonnées seront transmises au restaurant pour traiter la livraison."><div className="checkout-grid"><form className="form-card" onSubmit={handleSubmit}><WebsiteTrap /><h2>Vos coordonnées</h2><div className="form-grid"><label>Nom complet<input name="customerName" required minLength="2" maxLength="120" placeholder="Votre nom" /></label><label>Téléphone WhatsApp<input name="customerPhone" required type="tel" autoComplete="tel" placeholder="01 97 00 00 00" /></label><label className="form-wide">Adresse e-mail<input name="customerEmail" required type="email" autoComplete="email" placeholder="vous@exemple.com" /></label><label>Quartier<select name="zone" required value={zone} onChange={(event) => setZone(event.target.value)}><option value="" disabled>Choisir une zone</option>{deliveryZones.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}</select></label><label>Adresse de livraison<input name="deliveryAddress" required minLength="4" maxLength="300" autoComplete="street-address" placeholder="Quartier, rue, repère connu" /></label><label className="form-wide">Instructions pour le livreur<textarea name="deliveryInstructions" maxLength="500" placeholder="Un repère ou une précision (facultatif)" rows="3" /></label></div><h2 className="form-subhead">Mode de livraison</h2><div className="delivery-options"><label><input type="radio" name="deliveryMethod" value="standard" checked={deliveryMethod === 'standard'} onChange={() => setDeliveryMethod('standard')} /><span><Truck size={19} /><b>Standard</b><small>Selon votre zone</small></span></label><label><input type="radio" name="deliveryMethod" value="express" checked={deliveryMethod === 'express'} onChange={() => setDeliveryMethod('express')} /><span><Bike size={19} /><b>Express</b><small>Selon disponibilité</small></span></label></div><FormFeedback error={error} />{cart.length === 0 && <p className="form-feedback form-feedback-error">Votre panier est vide. Ajoutez un plat avant de commander.</p>}<button className="button button-primary button-full" type="submit" disabled={busy || cart.length === 0}>{busy ? 'Préparation du paiement…' : <>Payer par Mobile Money / carte <ArrowRight size={17} /></>}</button><p className="form-disclaimer"><ShieldCheck size={14} /> Paiement sécurisé sur la page FedaPay. Le montant est vérifié côté serveur.</p></form><aside className="order-summary"><h3>Votre commande</h3>{cart.map((item) => <div className="summary-item" key={item.id}><span>{item.qty} × {item.short}</span><b>{money(item.qty * item.price)}</b></div>)}<div className="subtotal-row"><span>Sous-total</span><b>{money(total)}</b></div><div className="summary-delivery"><span>Livraison · {zone || 'Zone à choisir'}</span><b>{deliveryFee ? money(deliveryFee) : '—'}</b></div><div className="summary-total"><span>Total à payer</span><b>{money(total + deliveryFee)}</b></div></aside></div></PageShell>;
}

export function PaymentReturn({ clear }) {
  const { orderId } = useParams();
  const [status, setStatus] = useState('checking');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!orderId) { setStatus('missing'); return undefined; }
    let active = true;
    let attempts = 0;
    let timer;
    const check = async () => {
      try {
        const result = await apiRequest(`/api/orders/${encodeURIComponent(orderId)}/status`);
        if (!active) return;
        if (result.paymentStatus === 'approved') {
          setStatus('approved');
          clear();
          return;
        }
        if (['declined', 'canceled', 'refunded'].includes(result.paymentStatus)) {
          setStatus('failed');
          return;
        }
        setStatus('pending');
      } catch (checkError) {
        if (active) { setStatus('error'); setError(checkError.message); }
      }
      attempts += 1;
      if (active && attempts < 12) timer = window.setTimeout(check, 5000);
    };
    check();
    return () => { active = false; window.clearTimeout(timer); };
  }, [orderId, clear]);

  const copy = {
    checking: ['VÉRIFICATION', 'Vérification du paiement…', 'Nous confirmons le statut auprès de FedaPay.'],
    pending: ['PAIEMENT EN COURS', 'Le paiement est en cours.', 'Cette page vérifiera encore son statut. Vous pouvez patienter quelques instants.'],
    approved: ['PAIEMENT CONFIRMÉ', 'Merci pour votre commande !', 'Le paiement est confirmé par FedaPay. THE EAT FOOD préparera votre livraison.'],
    failed: ['PAIEMENT NON ABOUTI', 'Le paiement n’a pas été confirmé.', 'Vous pouvez revenir au panier et réessayer.'],
    error: ['VÉRIFICATION IMPOSSIBLE', 'Le statut ne peut pas être vérifié.', error],
    missing: ['COMMANDE INTROUVABLE', 'Il manque la référence de commande.', 'Revenez au menu pour vérifier votre panier.'],
  }[status];
  return <PageShell eyebrow={copy[0]} title={copy[1]} sub={copy[2]}><div className="confirmation-card"><span className="confirm-check">{status === 'approved' ? <Check /> : <Clock3 />}</span><h2>{status === 'approved' ? 'À bientôt chez vous.' : 'Votre commande'}</h2><p>{status === 'approved' ? 'Référence : ' : ''}{status === 'approved' ? orderId : ''}</p>{status === 'pending' && <FormFeedback success="Ne fermez pas la page si la confirmation Mobile Money tarde." />}<Link to="/menu" className="button button-primary">Retour au menu <ArrowRight size={16} /></Link></div></PageShell>;
}

export function ContactPage() {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [success, setSuccess] = useState('');
  const handleSubmit = async (event) => { setBusy(true); setError(''); setSuccess(''); try { await submitForm('/api/contact', event); setSuccess('Votre message a été envoyé au restaurant.'); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  return <PageShell eyebrow="NOUS SOMMES À VOTRE ÉCOUTE" title="Contactez-nous" sub="Une question ou un problème avec une commande ? Appelez-nous ou écrivez-nous."><div className="contact-grid"><div className="contact-card"><h2>Parlons-en.</h2><p>Notre équipe vous répond pendant les heures d’ouverture.</p><div className="contact-detail"><MapPin /><div><small>ADRESSE</small><b>Sainte Cécile, Cotonou</b><span>Dans la von, en face de la mosquée</span></div></div><div className="contact-detail"><Clock3 /><div><small>HORAIRES</small><b>Tous les jours</b><span>De 9h à 20h</span></div></div><div className="contact-detail"><span className="phone-round">☎</span><div><small>TÉLÉPHONE</small><a href="tel:+2290144600714">01 44 60 07 14</a><span>Appel ou WhatsApp</span></div></div><a className="button button-primary" target="_blank" rel="noreferrer" href="https://wa.me/2290144600714">Écrire sur WhatsApp <ArrowRight size={16} /></a></div><form className="form-card" onSubmit={handleSubmit}><WebsiteTrap /><h2>Envoyez-nous un message</h2><label>Votre nom<input name="name" required minLength="2" maxLength="120" placeholder="Nom et prénoms" /></label><label>Votre téléphone<input name="phone" required type="tel" maxLength="30" placeholder="01 97 00 00 00" /></label><label>Numéro de commande <span className="optional">Facultatif</span><input name="orderReference" maxLength="80" placeholder="WKF-XXXXXX" /></label><label>Votre message<textarea name="message" required minLength="4" maxLength="3000" rows="5" placeholder="Comment pouvons-nous vous aider ?" /></label><FormFeedback error={error} success={success} /><button className="button button-primary button-full" type="submit" disabled={busy}>{busy ? 'Envoi…' : <>Envoyer mon message <ArrowRight size={17} /></>}</button><small className="form-disclaimer">Nous répondons tous les jours de 9h à 20h.</small></form></div></PageShell>;
}

export function EventPage() {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [success, setSuccess] = useState('');
  const handleSubmit = async (event) => { setBusy(true); setError(''); setSuccess(''); try { await submitForm('/api/event-quotes', event); setSuccess('Votre demande de devis a été envoyée.'); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  return <PageShell eyebrow="ÉVÉNEMENTS & ENTREPRISES" title={<>Un événement à <em>nourrir ?</em></>} sub="Culte, séminaire, réunion, anniversaire ou cérémonie : un menu sur mesure pour vos grands rassemblements."><div className="event-page-grid"><div className="event-info"><span className="event-icon-large"><Utensils size={31} /></span><h2>Des moments qui ont du goût.</h2><p>Parlez-nous de votre événement. Nous étudions votre demande et vous envoyons un devis sans engagement.</p><div className="event-tags"><span>Églises</span><span>Entreprises</span><span>Associations</span><span>Écoles</span></div><ul className="event-benefits"><li><Check size={16} /> Menu préparé selon vos envies</li><li><Check size={16} /> Devis personnalisé sans engagement</li><li><Check size={16} /> Service à Cotonou et Calavi</li></ul></div><form className="form-card" onSubmit={handleSubmit}><WebsiteTrap /><h2>Demander un devis</h2><div className="form-grid"><label>Nom complet<input name="name" required minLength="2" maxLength="120" placeholder="Votre nom" /></label><label>Organisation<input name="organization" maxLength="150" placeholder="Entreprise, association…" /></label><label>Téléphone<input name="phone" type="tel" required placeholder="01 97 00 00 00" /></label><label>Type d’événement<select name="eventType" required defaultValue=""><option value="" disabled>Choisir</option>{['Cérémonie', 'Réunion / séminaire', 'Anniversaire', 'Église', 'École', 'Autre'].map((item) => <option key={item}>{item}</option>)}</select></label><label>Date souhaitée<input name="eventDate" required type="date" min={new Date().toISOString().slice(0, 10)} /></label><label>Nombre de personnes<input name="guestCount" required type="number" min="1" max="10000" placeholder="Ex. 50" /></label><label className="form-wide">Votre demande<textarea name="details" maxLength="3000" rows="3" placeholder="Menu souhaité, lieu ou autres précisions" /></label></div><FormFeedback error={error} success={success} /><button className="button button-primary button-full" type="submit" disabled={busy}>{busy ? 'Envoi…' : <>Demander mon devis <ArrowRight size={17} /></>}</button></form></div></PageShell>;
}

export function DriverPage({ login = false }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [success, setSuccess] = useState('');
  const handleSubmit = async (event) => { setBusy(true); setError(''); setSuccess(''); try { await submitForm(login ? '/api/driver-access-requests' : '/api/driver-applications', event); setSuccess(login ? 'Votre demande d’accès a été envoyée à l’équipe.' : 'Votre candidature a été transmise à l’équipe.'); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  return <PageShell eyebrow={login ? 'ESPACE LIVREUR' : 'RECRUTEMENT'} title={login ? 'Heureux de vous revoir.' : <>Devenez livreur <em>THE EAT FOOD</em></>} sub={login ? 'Demandez un accès à votre espace livreur.' : 'Rejoignez notre équipe de livraison à Cotonou. Remplissez le formulaire, notre équipe étudiera votre candidature.'}><div className="driver-grid"><div className="driver-aside"><span className="driver-icon"><Bike size={30} /></span><h2>{login ? 'Votre espace, en toute simplicité.' : 'On roule ensemble ?'}</h2><p>{login ? 'Notre équipe vous aidera à activer votre accès.' : 'Une équipe à taille humaine, un suivi fourni et une réponse directement sur WhatsApp.'}</p><ul><li><Check size={15} /> Candidature gratuite</li><li><Check size={15} /> Application de suivi fournie</li><li><Check size={15} /> Réponse sur WhatsApp</li></ul>{!login && <p className="driver-login">Déjà livreur ? <Link to="/espace-livreur">Demander un accès <ArrowRight size={14} /></Link></p>}</div><form className="form-card" onSubmit={handleSubmit}><WebsiteTrap /><h2>{login ? 'Demander un accès' : 'Votre candidature'}</h2>{login ? <><p>Indiquez votre numéro. Notre équipe vous contactera pour activer votre compte. Ne saisissez pas de mot de passe ici.</p><label>Téléphone<input name="phone" required type="tel" maxLength="30" placeholder="01 97 00 00 00" /></label><FormFeedback error={error} success={success} /><button className="button button-primary button-full" disabled={busy}>{busy ? 'Envoi…' : <>Demander un accès <ArrowRight size={16} /></>}</button></> : <><h3 className="form-subhead">Vous</h3><div className="form-grid"><label>Nom *<input name="lastName" required minLength="2" maxLength="100" /></label><label>Prénoms *<input name="firstName" required minLength="2" maxLength="100" /></label><label>Date de naissance *<input name="birthDate" required type="date" max={new Date(Date.now() - 18 * 365.25 * 86400000).toISOString().slice(0, 10)} /></label><label>Téléphone WhatsApp *<input name="phone" required type="tel" maxLength="30" placeholder="01 97 00 00 00" /></label><label>Quartier de résidence *<input name="neighborhood" required minLength="2" maxLength="150" placeholder="Ex. Cadjèhoun" /></label><label>Repère connu<input name="landmark" maxLength="250" placeholder="Près du marché" /></label></div><h3 className="form-subhead">Votre transport</h3><div className="form-grid"><label>Moyen de transport *<select name="transport" required defaultValue=""><option value="" disabled>Choisir</option><option>Moto</option><option>Vélo</option><option>Autre</option></select></label><label>Plaque du véhicule *<input name="vehiclePlate" required minLength="2" maxLength="40" placeholder="AB 1234 RB" /></label><label className="form-wide">Vos disponibilités<textarea name="availability" maxLength="500" rows="2" placeholder="Ex. tous les soirs, week-ends" /></label></div><h3 className="form-subhead">Personne de confiance</h3><div className="form-grid"><label>Nom *<input name="emergencyName" required minLength="2" maxLength="150" /></label><label>Téléphone *<input name="emergencyPhone" required type="tel" maxLength="30" /></label><label className="form-wide">Lien avec vous<input name="emergencyRelationship" maxLength="80" placeholder="Parent, ami, employeur" /></label></div><label className="check-label"><input name="consent" required type="checkbox" value="true" /> J’accepte que THE EAT FOOD utilise ces informations pour étudier ma candidature.</label><FormFeedback error={error} success={success} /><button className="button button-primary button-full" disabled={busy}>{busy ? 'Envoi…' : <>Envoyer ma candidature <ArrowRight size={16} /></>}</button><small className="form-disclaimer">Aucun frais n’est demandé. Vous serez contacté après étude de votre dossier.</small></>}</form></div></PageShell>;
}

export function InfoModal({ close }) {
  const [email, setEmail] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [sent, setSent] = useState(false);
  const handleSubmit = async (event) => { setBusy(true); setError(''); try { await submitForm('/api/newsletter', event); setSent(true); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && close()}><form className="newsletter-modal" onSubmit={handleSubmit}><WebsiteTrap /><button type="button" className="modal-close" onClick={close}><X size={18} /></button><span className="newsletter-icon"><Heart size={22} /></span><div className="eyebrow"><span className="eyebrow-line" /> À NE PAS MANQUER</div><h2>Les nouveautés à table.</h2><p>Recevez les nouveaux plats et les petites nouvelles de THE EAT FOOD.</p><input name="email" type="email" required maxLength="254" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Votre adresse e-mail" /><FormFeedback error={error} success={sent ? 'Inscription enregistrée. Vous pourrez vous désinscrire en contactant le restaurant.' : ''} /><button className="button button-primary button-full" disabled={busy || sent}>{busy ? 'Envoi…' : sent ? 'Inscription confirmée' : <>M’inscrire <ArrowRight size={16} /></>}</button></form></div>;
}
