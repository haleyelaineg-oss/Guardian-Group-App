import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  INVOLVEMENT, PERMISSION_CHOICES, RELEVANCE, TEXT_LIMITS, TRAININGS, preselectedTraining,
} from '../../../../shared/training-feedback.mjs';
import './training-feedback.css';

function SurveySelect({ name, label, options, defaultValue = '' }) {
  const id = `feedback-${name}`;
  return (
    <div className="field-group">
      <label className="field-label" htmlFor={id}>{label} (required)</label>
      <select id={id} className="field-input field-select" name={name} defaultValue={defaultValue} required>
        <option value="">Select an answer</option>
        {Object.entries(options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </div>
  );
}

function SurveyText({ name, label, onChange }) {
  return (
    <label className="field-group">
      <span className="field-label">{label} (optional)</span>
      <textarea className="field-input" name={name} rows={3} maxLength={TEXT_LIMITS[name]} onChange={onChange} />
    </label>
  );
}

export default function TrainingFeedbackPage() {
  const { search } = useLocation();
  const [hasTestimonial, setHasTestimonial] = useState(false);
  const [permission, setPermission] = useState('');
  const [status, setStatus] = useState('ready');
  const [error, setError] = useState('');
  const pending = useRef(false);
  const submissionId = useRef(null);
  const successHeading = useRef(null);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Training Feedback — Guardian Group';
    return () => { document.title = previousTitle; };
  }, []);

  useEffect(() => {
    if (status === 'success') successHeading.current?.focus();
  }, [status]);

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;

    const fields = Object.fromEntries(new FormData(event.currentTarget));
    pending.current = true;
    setStatus('submitting');
    setError('');

    try {
      submissionId.current ??= crypto.randomUUID();
      const response = await fetch('/api/training-feedback', {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, id: submissionId.current }),
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) {
        setError(result.error || 'We couldn’t save your feedback. Please try again.');
        setStatus('error');
        return;
      }
      setStatus('success');
    } catch {
      setError('We couldn’t confirm your submission. Your answers are still here. Please try again.');
      setStatus('error');
    } finally {
      pending.current = false;
    }
  }

  function updateTestimonial(event) {
    const hasText = !!event.target.value.trim();
    setHasTestimonial(hasText);
    if (!hasText) setPermission('');
  }

  const submitting = status === 'submitting';

  return (
    <div className="training-feedback-screen">
      <header className="training-feedback-brand">
        <img src="/assets/logo-white.png" alt="" />
        <span>Guardian Group Safety &amp; Leadership Solutions</span>
      </header>
      <main className="training-feedback">
        {status === 'success' ? (
          <section className="training-feedback-card">
            <h1 ref={successHeading} tabIndex={-1}>Thanks for your feedback</h1>
            <p>Your response was submitted.</p>
          </section>
        ) : (
          <form className="training-feedback-card" onSubmit={submit}>
            <h1>Training feedback</h1>
            <p>Thanks for training with Guardian Group Safety &amp; Leadership Solutions. This takes about two minutes. Your feedback helps us improve future trainings. We won’t publish your feedback unless you separately give us permission to quote your testimonial.</p>
            <fieldset className="training-feedback-fields" disabled={submitting}>
              <legend>About your training</legend>
              <SurveySelect name="training" label="Training type" options={TRAININGS} defaultValue={preselectedTraining(search)} />
              <SurveySelect name="involvement" label="How were you involved?" options={INVOLVEMENT} />
              <SurveySelect name="relevance" label="How relevant was the training to your work?" options={RELEVANCE} />
              <SurveyText name="most_useful" label="What part of the training was most useful, and why?" />
              <SurveyText name="improvement" label="What’s one thing we could change to make the training better?" />
            </fieldset>
            <fieldset className="training-feedback-fields" disabled={submitting}>
              <legend>Testimonial (optional)</legend>
              <SurveyText name="testimonial" label="What would you tell another company considering this training?" onChange={updateTestimonial} />
              {hasTestimonial && (
                <fieldset className="training-feedback-permission">
                  <legend className="field-label">May we quote your testimonial? (optional)</legend>
                  <p>Your testimonial stays private unless you choose a website quote option. For an anonymous quote, leave identifying details out of your testimonial.</p>
                  {Object.entries(PERMISSION_CHOICES).map(([value, label]) => (
                    <label key={value}>
                      <input name="publication_permission" type="radio" value={value} checked={permission === value} onChange={() => setPermission(value)} />
                      <span>{label}</span>
                    </label>
                  ))}
                  {permission === 'attributed' && (
                    <label className="field-group training-feedback-attribution">
                      <span className="field-label">Attribution as you’d like it to appear (required for an attributed quote)</span>
                      <input className="field-input" name="attribution" maxLength={TEXT_LIMITS.attribution} required />
                    </label>
                  )}
                </fieldset>
              )}
            </fieldset>
            <div hidden>
              <label htmlFor="feedback-website">Leave this field empty</label>
              <input id="feedback-website" name="website" tabIndex={-1} autoComplete="off" />
            </div>
            {error && <p className="training-feedback-error" role="alert">{error}</p>}
            <button className="btn btn-primary" type="submit" disabled={submitting}>
              {submitting ? 'Submitting feedback…' : status === 'error' ? 'Retry submission' : 'Submit feedback'}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
