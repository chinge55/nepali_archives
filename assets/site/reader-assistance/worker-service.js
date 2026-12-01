// Send source references; the Worker resolves the text from its versioned archive.
export async function explain(request, {signal, status, verifying}) {
  const {endpoint, revision} = document.querySelector('script[data-reader-work]').dataset;
  const {operation, type, workId, title, author, sectionId, passageId, selectedText} = request;
  const body = JSON.stringify({operation, type, workId, title, author, sectionId, passageId, selectedText, sourceRevision: revision});
  const send = (token) => fetch(endpoint, {
    method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', signal,
    headers: token ? {'Content-Type':'application/json', 'X-Reader-Verification':token} : {'Content-Type':'application/json'},
    body,
  });
  let response;
  try {
    response = await send();
    if (response.status === 403) {
      const challenge = await response.json().catch(() => null);
      if (challenge?.error?.code === 'verification_required' && typeof challenge.siteKey === 'string') {
        verifying?.(true);
        const {verification} = await import('./verification.js');
        signal.throwIfAborted();
        const token = await verification(challenge.siteKey, status, signal);
        signal.throwIfAborted();
        verifying?.(false);
        response = await send(token);
      }
    }
  } catch (error) {
    if (signal.aborted || error.code === 'verification_script' || error.code === 'verification_challenge') throw error;
    throw Object.assign(new Error('Reader service unreachable'), {code: 'unavailable'});
  }
  if (!response.ok) {
    let code = {409:'stale_source', 413:'too_large', 429:'limit', 502:'unavailable', 503:'unavailable', 504:'unavailable'}[response.status] || 'error';
    if (response.status === 429 && (await response.json().catch(() => null))?.error?.code === 'monthly_limit') {
      code = 'monthly_limit';
    }
    throw Object.assign(new Error('Reader service error'), {code});
  }
  return response.json();
}
