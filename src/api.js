export async function apiRequest(path, body) {
  if (!/^https?:$/.test(window.location.protocol)) {
    throw new Error('Cette fonction nécessite le site hébergé en ligne.');
  }
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? { accept: 'application/json' } : { 'content-type': 'application/json', accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'La demande n’a pas pu être envoyée.');
  return result;
}

export async function submitForm(path, event) {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(form);
  const body = Object.fromEntries(formData.entries());
  body.website = formData.get('website') || '';
  if (formData.has('consent')) body.consent = formData.get('consent') === 'true';
  return apiRequest(path, body);
}
