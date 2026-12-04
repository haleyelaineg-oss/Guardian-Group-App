import { useEffect, useId, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import LoadingIndicator from '../../components/LoadingIndicator.jsx';
import { supabase } from '../../lib/supabase.js';
import { INVOLVEMENT, PERMISSION_LABELS, RELEVANCE, TRAININGS } from '../../../../shared/training-feedback.mjs';
import './training-feedback.css';

const RESPONSES_PATH = '/admin/trainings/survey-responses';
const PAGE_SIZE = 25;
const DATE_TIME = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function dateBoundary(value, nextDay = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  if (nextDay) date.setDate(date.getDate() + 1);
  return date.toISOString();
}

function FilterSelect({ label, options, value, onChange }) {
  const id = useId();
  return (
    <div className="field-group">
      <label className="field-label" htmlFor={id}>{label}</label>
      <select id={id} className="field-input field-select" value={value} onChange={onChange}>
        <option value="">All</option>
        {Object.entries(options).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </div>
  );
}

export default function SurveyResponsesPage() {
  const [params, setParams] = useSearchParams();
  const courseValue = params.get('course');
  const permissionValue = params.get('permission');
  const course = Object.hasOwn(TRAININGS, courseValue) ? courseValue : '';
  const permission = Object.hasOwn(PERMISSION_LABELS, permissionValue) ? permissionValue : '';
  const from = params.get('from') || '';
  const through = params.get('through') || '';
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.get('page'), 10) || 1));
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const reversedDates = from && through && from > through;
  const queryKey = JSON.stringify([course, permission, from, through, page, attempt]);

  useEffect(() => {
    if (reversedDates) return undefined;
    const controller = new AbortController();
    const start = (page - 1) * PAGE_SIZE;
    let query = supabase.from('training_survey_responses')
      .select('id, submitted_at, training, involvement, relevance, publication_permission')
      .order('submitted_at', { ascending: false })
      .order('id', { ascending: false })
      .range(start, start + PAGE_SIZE);
    if (course) query = query.eq('training', course);
    if (permission) query = query.eq('publication_permission', permission);
    const startDate = dateBoundary(from);
    const endDate = dateBoundary(through, true);
    if (startDate) query = query.gte('submitted_at', startDate);
    if (endDate) query = query.lt('submitted_at', endDate);
    query.abortSignal(controller.signal).then(({ data, error }) => {
      if (!controller.signal.aborted) setResult({ key: queryKey, rows: data || [], error });
    });
    return () => controller.abort();
  }, [course, permission, from, through, page, queryKey, reversedDates]);

  function filter(name, value) {
    const next = new URLSearchParams(params);
    next.delete('page');
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  }

  function goToPage(value) {
    const next = new URLSearchParams(params);
    if (value === 1) next.delete('page');
    else next.set('page', String(value));
    setParams(next);
  }

  const current = result?.key === queryKey ? result : null;
  return (
    <div className="view active">
      <div className="view-header"><h1 className="view-title">Survey Responses</h1></div>
      <div className="training-survey-filters" aria-label="Filter survey responses" role="group">
        <FilterSelect label="Course" options={TRAININGS} value={course} onChange={(e) => filter('course', e.target.value)} />
        <label className="field-group">
          <span className="field-label">Submitted from</span>
          <input type="date" className="field-input" value={from} onChange={(e) => filter('from', e.target.value)} />
        </label>
        <label className="field-group">
          <span className="field-label">Submitted through</span>
          <input type="date" className="field-input" value={through} onChange={(e) => filter('through', e.target.value)} />
        </label>
        <FilterSelect label="Testimonial permission" options={PERMISSION_LABELS} value={permission} onChange={(e) => filter('permission', e.target.value)} />
      </div>
      {reversedDates ? <p role="alert">The end date must be on or after the start date.</p>
        : !current ? <LoadingIndicator label="Loading survey responses…" />
        : current.error ? (
          <p className="empty-hint" role="alert">Couldn’t load survey responses.{' '}
            <button type="button" className="btn-sm btn-sm-ghost" onClick={() => setAttempt((value) => value + 1)}>Try Again</button>
          </p>
        ) : (
          <>
            <div className="responses-table-wrap">
              <table className="responses-table">
                <thead><tr><th scope="col" aria-sort="descending">Submitted</th><th scope="col">Course</th><th scope="col">Involvement</th><th scope="col">Relevance</th><th scope="col">Testimonial permission</th></tr></thead>
                <tbody>
                  {current.rows.slice(0, PAGE_SIZE).map((row) => (
                    <tr key={row.id}>
                      <td><Link to={{ pathname: `${RESPONSES_PATH}/${row.id}`, search: params.toString() }}
                        aria-label={`Open ${TRAININGS[row.training]} response from ${DATE_TIME.format(new Date(row.submitted_at))}`}>
                        {DATE_TIME.format(new Date(row.submitted_at))}
                      </Link></td>
                      <td>{TRAININGS[row.training]}</td>
                      <td>{INVOLVEMENT[row.involvement]}</td>
                      <td>{RELEVANCE[row.relevance]}</td>
                      <td>{PERMISSION_LABELS[row.publication_permission]}</td>
                    </tr>
                  ))}
                  {!current.rows.length && <tr><td colSpan={5}>No survey responses match these filters.</td></tr>}
                </tbody>
              </table>
            </div>
            {(page > 1 || current.rows.length > PAGE_SIZE) && (
              <div className="training-survey-pagination">
                <button className="btn btn-ghost" type="button" disabled={page === 1} onClick={() => goToPage(page - 1)}>Previous</button>
                <span>Page {page}</span>
                <button className="btn btn-ghost" type="button" disabled={current.rows.length <= PAGE_SIZE} onClick={() => goToPage(page + 1)}>Next</button>
              </div>
            )}
          </>
        )}
    </div>
  );
}

export function SurveyResponseDetailPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const [result, setResult] = useState(null);
  const [copyStatus, setCopyStatus] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    supabase.from('training_survey_responses')
      .select('submitted_at, training, involvement, relevance, most_useful, improvement, testimonial, publication_permission, attribution')
      .eq('id', id).abortSignal(controller.signal).maybeSingle()
      .then(({ data, error }) => {
        if (!controller.signal.aborted) setResult({ data, error });
      });
    return () => controller.abort();
  }, [id, attempt]);

  const row = result?.data;
  let quote = '';
  if (row?.testimonial && row.publication_permission === 'anonymous') quote = `“${row.testimonial}”`;
  if (row?.testimonial && row.publication_permission === 'attributed' && row.attribution) {
    quote = `“${row.testimonial}”\n— ${row.attribution}`;
  }

  async function copyQuote() {
    try {
      await navigator.clipboard.writeText(quote);
      setCopyStatus('Website quote copied.');
    } catch {
      setCopyStatus('Couldn’t copy automatically. Select and copy the website quote below.');
    }
  }

  return (
    <div className="view active training-response-detail">
      <Link to={{ pathname: RESPONSES_PATH, search: params.toString() }}>Back to Survey Responses</Link>
      <div className="view-header"><h1 className="view-title">Survey Response</h1></div>
      {!result ? <LoadingIndicator label="Loading survey response…" /> : result.error ? (
        <p role="alert">Couldn’t load this response.{' '}
          <button type="button" className="btn-sm btn-sm-ghost" onClick={() => { setResult(null); setAttempt((value) => value + 1); }}>Try Again</button>
        </p>
      ) : !row ? <p>This response is unavailable.</p> : (
        <>
          <dl className="training-response-summary">
            <div><dt>Submitted</dt><dd>{DATE_TIME.format(new Date(row.submitted_at))}</dd></div>
            <div><dt>Course</dt><dd>{TRAININGS[row.training]}</dd></div>
            <div><dt>Involvement</dt><dd>{INVOLVEMENT[row.involvement]}</dd></div>
            <div><dt>Relevance</dt><dd>{RELEVANCE[row.relevance]}</dd></div>
          </dl>
          <section className="training-response-section">
            <h2>Private feedback</h2>
            <h3>What part of the training was most useful, and why?</h3>
            <p>{row.most_useful || 'No answer.'}</p>
            <h3>What’s one thing we could change to make the training better?</h3>
            <p>{row.improvement || 'No answer.'}</p>
          </section>
          <section className="training-response-section">
            <h2>Testimonial</h2>
            <p><strong>{PERMISSION_LABELS[row.publication_permission]}</strong></p>
            <p>{row.testimonial || 'No testimonial provided.'}</p>
            {quote && (
              <div className="training-response-quote">
                <div className="field-group">
                  <label className="field-label" htmlFor="training-website-quote">Website quote</label>
                  <textarea id="training-website-quote" className="field-input" readOnly value={quote} rows={4} />
                </div>
                <button type="button" className="btn btn-primary" onClick={copyQuote}>Copy website quote</button>
                <p role="status">{copyStatus}</p>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
