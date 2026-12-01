const PRODUCTS = new Map([
  [1, { name: 'Pomme frite + Alloco + Aileron', price: 2500 }],
  [2, { name: 'Bomiwô + 2 Ailerons Braisés', price: 3500 }],
  [3, { name: 'Bomiwô + ½ Poulet Braisé', price: 3000 }],
  [4, { name: 'Riz au Gras + Aileron Braisé', price: 2500 }],
  [5, { name: 'Riz au Gras + Aileron', price: 3000 }],
  [6, { name: 'Riz Pilaf + Aileron Braisé', price: 2500 }],
  [7, { name: 'Piron + Croupion de dinde', price: 2000 }],
  [8, { name: 'Yaourt aux fruits', price: 2000 }],
  [9, { name: 'Jus de bissap maison', price: 1000 }],
  [10, { name: 'Jus de gingembre', price: 1000 }],
]);

const DELIVERY = {
  'Zone A': { standard: 500, express: 800 },
  'Zone B': { standard: 800, express: 1000 },
  'Zone C': { standard: 1000, express: 1300 },
  'Zone D': { standard: 1200, express: 1500 },
  'Zone E': { standard: 1500, express: 2000 },
};

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

function withSecurityHeaders(response, request) {
  const headers = new Headers(response.headers);
  headers.set('x-content-type-options', 'nosniff');
  headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  headers.set('x-frame-options', 'DENY');
  headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  if (new URL(request.url).protocol === 'https:') {
    headers.set('strict-transport-security', 'max-age=31536000');
  }
  if ((headers.get('content-type') || '').includes('text/html')) {
    headers.set('content-security-policy', [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' https://images.unsplash.com data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '));
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function enforceRateLimit(request, env, bindingName) {
  const limiter = env[bindingName];
  const url = new URL(request.url);
  const address = request.headers.get('cf-connecting-ip')
    || (['localhost', '127.0.0.1', '::1'].includes(url.hostname) ? 'local-development' : '');
  if (!limiter || !address) return json({ error: 'Protection anti-abus temporairement indisponible.' }, 503);

  try {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(address)));
    const key = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
    const { success } = await limiter.limit({ key });
    return success ? null : json({ error: 'Trop de demandes. Réessayez dans une minute.' }, 429);
  } catch (error) {
    console.error('Rate limiter unavailable', error);
    return json({ error: 'Protection anti-abus temporairement indisponible.' }, 503);
  }
}

function clean(value, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}

function validPhone(value) {
  return /^\+?[0-9 ()-]{8,20}$/.test(clean(value, 30));
}

async function readJson(request) {
  const length = Number(request.headers.get('content-length') || 0);
  if (length > 20_000) throw new Error('Payload trop volumineux.');
  const raw = await request.text();
  if (raw.length > 20_000) throw new Error('Payload trop volumineux.');
  return JSON.parse(raw);
}

function validateSubmission(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  // Honeypot for simple form spam. Never store the field.
  return !clean(body.website, 200);
}

function fedapayBase(env) {
  return env.FEDAPAY_ENV === 'live'
    ? 'https://api.fedapay.com/v1'
    : 'https://sandbox-api.fedapay.com/v1';
}

async function fedapayRequest(env, path, init = {}) {
  if (!env.FEDAPAY_SECRET_KEY) throw new Error('Paiement en ligne non configuré.');
  const response = await fetch(`${fedapayBase(env)}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${env.FEDAPAY_SECRET_KEY}`,
      'content-type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error('FedaPay API error', response.status, JSON.stringify(result).slice(0, 1000));
    throw new Error('Impossible de démarrer le paiement. Réessayez dans un instant.');
  }
  return result;
}

function entityFrom(payload) {
  return payload?.['v1/transaction'] || payload?.transaction || payload?.data || payload;
}

function splitName(value) {
  const parts = clean(value, 120).split(/\s+/).filter(Boolean);
  return { firstname: parts.shift() || 'Client', lastname: parts.join(' ') || 'THE EAT FOOD' };
}

function beninPhone(value) {
  const digits = clean(value, 30).replace(/\D/g, '');
  return digits.startsWith('229') ? `+${digits}` : `+229${digits}`;
}

async function createOrder(request, env, url) {
  const body = await readJson(request);
  if (!validateSubmission(body)) return json({ error: 'Formulaire invalide.' }, 400);
  if (!env.DB) return json({ error: 'Base de données non configurée.' }, 503);
  if (!env.FEDAPAY_SECRET_KEY) return json({ error: 'Le paiement en ligne n’est pas encore configuré. Contactez le restaurant.' }, 503);

  const customerName = clean(body.customerName, 120);
  const customerEmail = clean(body.customerEmail, 254).toLowerCase();
  const customerPhone = clean(body.customerPhone, 30);
  const zone = clean(body.zone, 20);
  const deliveryMethod = clean(body.deliveryMethod, 20);
  const deliveryAddress = clean(body.deliveryAddress, 300);
  const deliveryInstructions = clean(body.deliveryInstructions, 500);

  if (customerName.length < 2 || !/^\S+@\S+\.\S+$/.test(customerEmail) || !validPhone(customerPhone)) {
    return json({ error: 'Vérifiez le nom, le courriel et le numéro de téléphone.' }, 400);
  }
  if (!DELIVERY[zone] || !['standard', 'express'].includes(deliveryMethod) || deliveryAddress.length < 4) {
    return json({ error: 'Vérifiez la zone, le mode et l’adresse de livraison.' }, 400);
  }
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 20) {
    return json({ error: 'Le panier est vide ou invalide.' }, 400);
  }

  const items = [];
  for (const item of body.items) {
    const product = PRODUCTS.get(Number(item?.id));
    const quantity = Number(item?.quantity);
    if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      return json({ error: 'Un article du panier est invalide.' }, 400);
    }
    items.push({ id: Number(item.id), name: product.name, price: product.price, quantity });
  }
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const deliveryFee = DELIVERY[zone][deliveryMethod];
  const total = subtotal + deliveryFee;
  const id = crypto.randomUUID();
  const { firstname, lastname } = splitName(customerName);
  const origin = url.origin;

  try {
    const txResponse = await fedapayRequest(env, '/transactions', {
      method: 'POST',
      body: JSON.stringify({
        description: `THE EAT FOOD commande ${id}`,
        amount: total,
        currency: { iso: 'XOF' },
        callback_url: `${origin}/#/paiement/${encodeURIComponent(id)}`,
        custom_metadata: { order_id: id },
        customer: {
          firstname,
          lastname,
          email: customerEmail,
          phone_number: { number: beninPhone(customerPhone), country: 'BJ' },
        },
      }),
    });
    const transaction = entityFrom(txResponse);
    const transactionId = transaction?.id;
    if (!transactionId) throw new Error('Réponse de paiement invalide.');
    const tokenResponse = await fedapayRequest(env, `/transactions/${encodeURIComponent(transactionId)}/token`, { method: 'POST' });
    const token = tokenResponse?.token || tokenResponse?.['v1/token'] || entityFrom(tokenResponse)?.token;
    const checkoutUrl = tokenResponse?.url || token?.url || tokenResponse?.['v1/token']?.url;
    if (!checkoutUrl || !/^https:\/\//i.test(checkoutUrl)) throw new Error('Lien de paiement indisponible.');

    await env.DB.prepare(`INSERT INTO orders
      (id, customer_name, customer_email, customer_phone, delivery_zone, delivery_address,
       delivery_instructions, delivery_method, items_json, subtotal_xof, delivery_fee_xof,
       total_xof, provider_transaction_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, customerName, customerEmail, customerPhone, zone, deliveryAddress,
        deliveryInstructions, deliveryMethod, JSON.stringify(items), subtotal, deliveryFee,
        total, String(transactionId))
      .run();

    return json({ orderId: id, checkoutUrl, subtotal, deliveryFee, total }, 201);
  } catch (error) {
    console.error('Order/payment creation failed', error);
    return json({ error: error.message || 'La commande n’a pas pu être enregistrée.' }, 502);
  }
}

async function paymentStatus(id, env) {
  if (!env.DB) return json({ error: 'Base de données non configurée.' }, 503);
  const order = await env.DB.prepare('SELECT id, provider_transaction_id, payment_status, total_xof FROM orders WHERE id = ?').bind(id).first();
  if (!order) return json({ error: 'Commande introuvable.' }, 404);
  if (!order.provider_transaction_id) return json({ error: 'Paiement introuvable.' }, 404);
  try {
    const response = await fedapayRequest(env, `/transactions/${encodeURIComponent(order.provider_transaction_id)}`);
    const transaction = entityFrom(response);
    const status = clean(transaction?.status, 30).toLowerCase();
    const mapped = ['approved', 'declined', 'canceled', 'refunded', 'pending'].includes(status) ? status : 'pending';
    await env.DB.prepare("UPDATE orders SET payment_status = ?, order_status = ?, updated_at = datetime('now') WHERE id = ?")
      .bind(mapped, mapped === 'approved' ? 'confirmed' : (['declined', 'canceled', 'refunded'].includes(mapped) ? 'payment_failed' : 'awaiting_payment'), id)
      .run();
    return json({ orderId: id, paymentStatus: mapped, total: order.total_xof });
  } catch (error) {
    console.error('Payment status lookup failed', error);
    return json({ error: 'Le statut du paiement ne peut pas être vérifié pour le moment.' }, 502);
  }
}

async function verifyFedaPaySignature(rawBody, header, secret) {
  if (!header || !secret) return false;
  const fields = Object.fromEntries(header.split(',').map((part) => {
    const at = part.indexOf('=');
    return at < 0 ? ['', ''] : [part.slice(0, at).trim(), part.slice(at + 1).trim()];
  }));
  const timestamp = Number(fields.t);
  if (!Number.isInteger(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300 || !fields.s) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${rawBody}`)));
  const expected = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  if (expected.length !== fields.s.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i += 1) mismatch |= expected.charCodeAt(i) ^ fields.s.charCodeAt(i);
  return mismatch === 0;
}

async function fedapayWebhook(request, env) {
  if (!env.DB || !env.FEDAPAY_WEBHOOK_SECRET) return json({ error: 'Webhook non configuré.' }, 503);
  const raw = await request.text();
  if (raw.length > 100_000) return json({ error: 'Payload trop volumineux.' }, 413);
  const signature = request.headers.get('x-fedapay-signature');
  if (!await verifyFedaPaySignature(raw, signature, env.FEDAPAY_WEBHOOK_SECRET)) return json({ error: 'Signature invalide.' }, 400);
  let event;
  try { event = JSON.parse(raw); } catch { return json({ error: 'JSON invalide.' }, 400); }

  const eventName = clean(event?.name || event?.type, 80);
  const entity = event?.entity || event?.data?.entity || event?.data || event?.object || {};
  const transactionId = entity?.id || entity?.object?.id;
  if (!transactionId || !eventName.startsWith('transaction.')) return json({ received: true });

  const statusByEvent = {
    'transaction.approved': 'approved',
    'transaction.declined': 'declined',
    'transaction.canceled': 'canceled',
    'transaction.refunded': 'refunded',
  };
  const status = statusByEvent[eventName];
  if (status) {
    await env.DB.prepare("UPDATE orders SET payment_status = ?, order_status = ?, updated_at = datetime('now') WHERE provider_transaction_id = ?")
      .bind(status, status === 'approved' ? 'confirmed' : 'payment_failed', String(transactionId)).run();
  }
  return json({ received: true });
}

async function saveContact(body, env) {
  const name = clean(body.name, 120), phone = clean(body.phone, 30);
  const message = clean(body.message, 3000), reference = clean(body.orderReference, 80);
  if (name.length < 2 || !validPhone(phone) || message.length < 4) return json({ error: 'Vérifiez le nom, le téléphone et le message.' }, 400);
  await env.DB.prepare('INSERT INTO contact_messages (id, name, phone, order_reference, message) VALUES (?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), name, phone, reference, message).run();
  return json({ received: true }, 201);
}

async function saveQuote(body, env) {
  const name = clean(body.name, 120), organization = clean(body.organization, 150), phone = clean(body.phone, 30);
  const eventType = clean(body.eventType, 80), eventDate = clean(body.eventDate, 10), guestCount = Number(body.guestCount);
  const details = clean(body.details, 3000);
  if (name.length < 2 || !validPhone(phone) || !eventType || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate) || !Number.isInteger(guestCount) || guestCount < 1 || guestCount > 10000) {
    return json({ error: 'Vérifiez les champs de la demande de devis.' }, 400);
  }
  await env.DB.prepare(`INSERT INTO event_quotes (id, name, organization, phone, event_type, event_date, guest_count, details)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(crypto.randomUUID(), name, organization, phone, eventType, eventDate, guestCount, details).run();
  return json({ received: true }, 201);
}

async function saveDriverApplication(body, env) {
  const lastName = clean(body.lastName, 100), firstName = clean(body.firstName, 100), birthDate = clean(body.birthDate, 10);
  const phone = clean(body.phone, 30), neighborhood = clean(body.neighborhood, 150), landmark = clean(body.landmark, 250);
  const transport = clean(body.transport, 40), plate = clean(body.vehiclePlate, 40), availability = clean(body.availability, 500);
  const emergencyName = clean(body.emergencyName, 150), emergencyPhone = clean(body.emergencyPhone, 30);
  const relationship = clean(body.emergencyRelationship, 80);
  const born = new Date(`${birthDate}T00:00:00Z`);
  const adultDate = new Date(); adultDate.setUTCFullYear(adultDate.getUTCFullYear() - 18);
  if (lastName.length < 2 || firstName.length < 2 || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || Number.isNaN(born.getTime()) || born > adultDate || !validPhone(phone) || neighborhood.length < 2 || !['Moto', 'Vélo', 'Autre'].includes(transport) || plate.length < 2 || emergencyName.length < 2 || !validPhone(emergencyPhone) || body.consent !== true) {
    return json({ error: 'Vérifiez les champs requis et votre consentement.' }, 400);
  }
  await env.DB.prepare(`INSERT INTO driver_applications
    (id, last_name, first_name, birth_date, phone, neighborhood, landmark, transport,
     vehicle_plate, availability, emergency_name, emergency_phone, emergency_relationship, consent_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`)
    .bind(crypto.randomUUID(), lastName, firstName, birthDate, phone, neighborhood, landmark, transport, plate, availability, emergencyName, emergencyPhone, relationship).run();
  return json({ received: true }, 201);
}

async function saveNewsletter(body, env) {
  const email = clean(body.email, 254).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return json({ error: 'Adresse e-mail invalide.' }, 400);
  await env.DB.prepare('INSERT OR IGNORE INTO newsletter_subscribers (id, email) VALUES (?, ?)')
    .bind(crypto.randomUUID(), email).run();
  return json({ received: true }, 201);
}

async function saveDriverAccess(body, env) {
  const phone = clean(body.phone, 30);
  if (!validPhone(phone)) return json({ error: 'Numéro de téléphone invalide.' }, 400);
  await env.DB.prepare('INSERT INTO driver_access_requests (id, phone) VALUES (?, ?)')
    .bind(crypto.randomUUID(), phone).run();
  return json({ received: true }, 201);
}

async function handleRequest(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { allow: 'GET, POST, OPTIONS' } });
    if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'Méthode non autorisée.' }, 405);

    const isWebhook = url.pathname === '/api/webhooks/fedapay' && request.method === 'POST';
    if (request.method === 'POST' && !isWebhook && request.headers.get('origin') !== url.origin) {
      return json({ error: 'Origine non autorisée.' }, 403);
    }

    try {
      if (url.pathname === '/api/health' && request.method === 'GET') {
        return json({ ok: true, databaseConfigured: Boolean(env.DB), paymentsConfigured: Boolean(env.FEDAPAY_SECRET_KEY) });
      }
      if (url.pathname === '/api/orders' && request.method === 'POST') return await createOrder(request, env, url);
      const orderMatch = url.pathname.match(/^\/api\/orders\/([0-9a-f-]{36})\/status$/i);
      if (orderMatch && request.method === 'GET') {
        const limited = await enforceRateLimit(request, env, 'STATUS_RATE_LIMITER');
        if (limited) return limited;
        return await paymentStatus(orderMatch[1], env);
      }
      if (url.pathname === '/api/webhooks/fedapay' && request.method === 'POST') return await fedapayWebhook(request, env);

      const postRoutes = {
        '/api/contact': saveContact,
        '/api/event-quotes': saveQuote,
        '/api/driver-applications': saveDriverApplication,
        '/api/newsletter': saveNewsletter,
        '/api/driver-access-requests': saveDriverAccess,
      };
      const handler = postRoutes[url.pathname];
      if (handler && request.method === 'POST') {
        const limited = await enforceRateLimit(request, env, 'FORM_RATE_LIMITER');
        if (limited) return limited;
        if (!env.DB) return json({ error: 'Base de données non configurée.' }, 503);
        const body = await readJson(request);
        if (!validateSubmission(body)) return json({ received: true }, 202);
        return await handler(body, env);
      }
      return json({ error: 'Route API introuvable.' }, 404);
    } catch (error) {
      console.error('API request failed', error);
      if (error instanceof SyntaxError) return json({ error: 'Corps JSON invalide.' }, 400);
      return json({ error: 'Une erreur est survenue. Réessayez plus tard.' }, 500);
    }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/orders' && request.method === 'POST') {
      if (request.headers.get('origin') !== url.origin) {
        return withSecurityHeaders(json({ error: 'Origine non autorisée.' }, 403), request);
      }
      const limited = await enforceRateLimit(request, env, 'ORDER_RATE_LIMITER');
      if (limited) return withSecurityHeaders(limited, request);
    }
    return withSecurityHeaders(await handleRequest(request, env), request);
  },
};
