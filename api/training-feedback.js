const { createHmac } = require('node:crypto');
const { isIP } = require('node:net');
const { createClient } = require('@supabase/supabase-js');

const MAX_BYTES = 40 * 1024;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

module.exports = async function submitTrainingFeedback(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const reply = (status, body) => res.status(status).json(body);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return reply(405, { error: 'Use POST to submit feedback.' });
  }
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    return reply(415, { error: 'Send feedback as JSON.' });
  }
  if (Number(req.headers['content-length']) > MAX_BYTES) {
    return reply(413, { error: 'Your feedback is too long.' });
  }

  let body;
  try {
    body = req.body;
    if (Buffer.byteLength(JSON.stringify(body) ?? '') > MAX_BYTES) {
      return reply(413, { error: 'Your feedback is too long.' });
    }
  } catch {
    return reply(400, { error: 'We couldn’t read your feedback.' });
  }

  const { TRAININGS, INVOLVEMENT, RELEVANCE, PERMISSION_CHOICES, TEXT_LIMITS } =
    await import('../shared/training-feedback.mjs');
  const allowed = (options, value) => typeof value === 'string' && Object.hasOwn(options, value);
  if (!body || typeof body !== 'object' || typeof body.id !== 'string' || !UUID_V4.test(body.id)
      || !allowed(TRAININGS, body.training) || !allowed(INVOLVEMENT, body.involvement)
      || !allowed(RELEVANCE, body.relevance)) {
    return reply(400, { error: 'Choose a training, your involvement, and a relevance rating.' });
  }
  if (body.website) {
    return reply(400, { error: 'We couldn’t accept this submission. Please try again.' });
  }

  const feedback = { id: body.id, training: body.training, involvement: body.involvement, relevance: body.relevance };
  for (const [field, max] of Object.entries(TEXT_LIMITS)) {
    const value = body[field] ?? '';
    if (typeof value !== 'string' || value.length > max || value.includes('\0')) {
      return reply(400, { error: `Keep ${field.replaceAll('_', ' ')} to ${max} characters or fewer.` });
    }
    feedback[field] = value.trim() || null;
  }

  const permission = body.publication_permission ?? '';
  if (permission !== '' && !allowed(PERMISSION_CHOICES, permission)) {
    return reply(400, { error: 'Choose one of the testimonial permission options.' });
  }
  feedback.publication_permission = (feedback.testimonial && permission) || 'private';
  if (feedback.publication_permission === 'attributed' && !feedback.attribution) {
    return reply(400, { error: 'Enter the attribution you’d like us to use, or choose a different permission.' });
  }
  if (feedback.publication_permission !== 'attributed') feedback.attribution = null;
  feedback.consent_wording = feedback.publication_permission === 'private' ? null : PERMISSION_CHOICES[feedback.publication_permission];

  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VERCEL, VERCEL_ENV } = process.env;
  const forwardedIp = req.headers['x-vercel-forwarded-for'] || '';
  const ip = VERCEL && VERCEL_ENV !== 'development' ? forwardedIp : req.socket?.remoteAddress;
  const retryMessage = 'We couldn’t save your feedback. Your answers are still here. Please try again.';
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || typeof ip !== 'string' || !isIP(ip)) {
    console.error('Training feedback submission configuration is incomplete.');
    return reply(503, { error: retryMessage });
  }

  try {
    const bucket = Math.floor(Date.now() / 900_000);
    const rateKey = createHmac('sha256', SUPABASE_SERVICE_ROLE_KEY)
      .update(`training-feedback:${bucket}:${ip}`).digest('hex');
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await supabase.rpc('submit_training_survey_response', {
      response: feedback, rate_key: rateKey, rate_bucket: bucket,
    });
    if (error) throw error;
    if (data === 'rate_limited') {
      res.setHeader('Retry-After', String(900 - Math.floor(Date.now() / 1000) % 900));
      return reply(429, { error: 'Too many responses from this connection. Please wait a few minutes and try again.' });
    }
    if (data !== 'saved') throw new Error('Unexpected submission status');
    return reply(200, { success: true });
  } catch (error) {
    console.error('Training feedback submission failed.', error.code || 'unknown');
    return reply(503, { error: retryMessage });
  }
};
