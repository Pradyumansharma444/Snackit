import {WorkspaceTools} from './WorkspaceTools';
import { useState, useEffect, useRef } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  FileCheck2,
  History,
  LayoutDashboard,
  LogOut,
  MessageSquare,

  Search,
  ShieldCheck,
  Store,
  TriangleAlert,
  Ellipsis,
  LifeBuoy,
} from 'lucide-react';
import { api, post } from '../lib/api';
import { Sheet } from './Shell';
import { Choice } from './Choice';
import { dateLabel, listing, documents } from './vendorModel';
import type { getAdminGovernanceOverview } from '../db/repository';
import './vendor.css';
import './workspace.css';

type Overview = Awaited<ReturnType<typeof getAdminGovernanceOverview>>;
type Decision = {
  title: string;
  subject: string;
  url: string;
  body: Record<string, string>;
  note?: string;
};
const sections = [
  ['Overview', '', LayoutDashboard],
  ['Stalls', 'stalls', Store],
  ['Documents', 'documents', FileCheck2],
  ['Reports', 'reports', TriangleAlert],
  ['Reviews', 'reviews', MessageSquare],
  ['Review history', 'history', History],
  ['Help', 'help', LifeBuoy],
] as const;
const unresolved = ['submitted', 'under_investigation', 'vendor_responded'];
export function AdminDashboard({
  path,
  go,
  signOut,
  onRefreshGlobalVendors,
}: {
  path: string;
  go: (url: string) => void;
  signOut: () => void;
  onRefreshGlobalVendors: () => void;
}) {
  const active =
    sections.find((s) => s[1] === path.split('/')[2]) || sections[0];
  const section = active[1];
  const [data, set] = useState<Overview>();
  const [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [notice, notify] = useState('');
  const [more, expand] = useState(false),
    [query, search] = useState(''),
    [status, filter] = useState('');
  const [action, ask] = useState<Decision | null>(null);
  const lock = useRef(false);
  async function reload(decision?: Decision, note = '') {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    fail('');
    notify('');
    try {
      if (decision) {
        await post('admin/' + decision.url, {
          ...decision.body,
          ...(decision.note
            ? { [decision.note]: note.trim() || decision.title }
            : {}),
        });
        ask(null);
        notify('Decision saved.');
        onRefreshGlobalVendors();
      }
      set(await api('admin/overview'));return true;
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  useEffect(() => {
    void reload();
  }, []);
  useEffect(() => {
    expand(false);
    document.title = active[0] + ' · Snackit Admin';
  }, [section]);
  function visit(key: string, term = '', state = '') {
    filter(state);
    search(term);
    expand(false);
    notify('');
    go('/admin' + (key ? '/' + key : ''));
  }
  const nav = (list: readonly (typeof sections)[number][]) =>
    list.map(([label, key, Icon]) => (
      <button
        key={key}
        aria-current={section === key ? 'page' : undefined}
        onClick={() => visit(key)}
      >
        <Icon size={20} />
        {label}
      </button>
    ));
  const exit = (
    <>
      <button onClick={() => go('/home')}>
        <ArrowUpRight size={18} />
        Open Snackit
      </button>
      <button onClick={signOut}>
        <LogOut size={18} />
        Log out
      </button>
    </>
  );
  if (!data)
    return (
      <div className="vd-loading">
        <ShieldCheck size={36} />
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button className="solid" onClick={() => reload()}>
              Try again
            </button>
            <button onClick={() => go('/home')}>Go home</button>
          </>
        ) : (
          <b>Opening admin workspace…</b>
        )}
      </div>
    );
  const {
    vendors,
    documents: docs,
    reviews,
    complaints,
    reviewAuditHistory,
  } = data;
  const vendor = (id: string) => vendors.find((v) => v.vendorId === id);
  const name = (id: string) => vendor(id)?.businessName || id;
  const pending = vendors.filter((v) => listing(v) === 'Under review');
  const openReports = complaints.filter((c) => unresolved.includes(c.status));
  const queue = [
    {
      title: 'Stalls in review',
      count: pending.length,
      key: 'stalls',
      state: 'Under review',
      icon: Store,
    },
    {
      title: 'Pending documents',
      count: docs.filter((d) => d.status === 'pending').length,
      key: 'documents',
      state: 'pending',
      icon: FileCheck2,
    },
    {
      title: 'Open reports',
      count: openReports.length,
      key: 'reports',
      state: 'Open',
      icon: TriangleAlert,
    },
    {
      title: 'Held reviews',
      count: reviews.filter((r) => r.moderationStatus === 'quarantined').length,
      key: 'reviews',
      state: 'quarantined',
      icon: MessageSquare,
    },
  ];
  const options: Record<string, string[]> = {
    stalls: ['Under review', 'Published', 'Needs attention', 'Appeals'],
    documents: ['pending', 'verified', 'rejected'],
    reports: ['Open', 'confirmed_violation', 'dismissed', 'resolved'],
    reviews: ['published', 'quarantined', 'rejected'],
  };
  const match = (id: string, text: string, states: string[]) =>
    (!status || states.includes(status)) &&
    [name(id), id, text]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  const btn = (
    title: string,
    subject: string,
    url: string,
    body: Record<string, string>,
    note?: string
  ) => (
    <button
      className="outline"
      disabled={busy}
      onClick={() => {
        fail('');
        ask({ title, subject, url, body, note });
      }}
    >
      {title}
    </button>
  );
  const rows =
    section === 'stalls'
      ? vendors
          .filter((v) =>
            match(v.vendorId, v.locality, [
              listing(v),
              v.appealStatus === 'pending' ? 'Appeals' : '',
            ])
          )
          .map((v) => {
            const url = 'vendors/' + encodeURIComponent(v.vendorId) + '/verify';
            const subject = v.businessName + ' · ' + v.vendorId;
            return (
              <article className="vd-box" key={v.vendorId}>
                <div className="vd-title">
                  <h2>{v.businessName}</h2>
                  <span className="vd-status" data-state={listing(v)}>
                    {listing(v)}
                  </span>
                </div>
                <small>
                  {v.vendorId} · {v.stallType}
                </small>
                <p>
                  {v.address} · {v.locality}
                  <br />
                  {v.phone} · GPS {v.latitude}, {v.longitude}
                </p>
                <div className="vd-row">
                  <b>Identity</b>
                  {v.identityVerificationStatus}
                </div>
                <button
                  className="vd-row"
                  onClick={() => visit('documents', v.vendorId)}
                >
                  <b>Business documents</b>
                  {v.documentVerificationStatus}
                  <ChevronRight />
                </button>
                <p>
                  Investigation · {v.investigationStatus.replaceAll('_', ' ')} ·
                  Score {v.reputationScore}
                </p>
                <div className="vd-actions">
                  {v.identityVerificationStatus !== 'verified' &&
                    btn('Approve identity', subject, url, {
                      identityVerificationStatus: 'verified',
                    })}
                  {v.identityVerificationStatus !== 'rejected' &&
                    btn('Reject identity', subject, url, {
                      identityVerificationStatus: 'rejected',
                    })}
                  <button
                    className="solid"
                    onClick={() => visit('documents', v.vendorId)}
                  >
                    Review documents
                  </button>
                </div>
                {v.appealMessage && (
                  <p>
                    Appeal · {v.appealStatus} · {v.appealMessage}
                  </p>
                )}
                {v.appealStatus === 'pending' && (
                  <div className="vd-actions">
                    {btn('Approve appeal & clear penalty', subject, url, {
                      appealStatus: 'approved',
                    })}
                    {btn('Reject appeal', subject, url, {
                      appealStatus: 'rejected',
                    })}
                  </div>
                )}
              </article>
            );
          })
      : section === 'documents'
        ? docs
            .filter((d) =>
              match(d.vendorId, d.documentNumber + ' ' + d.documentType, [
                d.status,
              ])
            )
            .map((d) => {
              const url = 'documents/' + d.id + '/review';
              const subject = name(d.vendorId) + ' · ' + d.documentNumber;
              return (
                <article className="vd-box" key={d.id}>
                  <small>
                    {d.vendorId} · {dateLabel(d.submittedAt)}
                  </small>
                  <h2>{name(d.vendorId)}</h2>
                  <div className="vd-row">
                    <b>
                      {documents[d.documentType as keyof typeof documents] ||
                        d.documentType}
                      <small>{d.documentNumber}</small>
                    </b>
                    {d.status}
                  </div>
                  {d.documentUrl.startsWith('https://') && (
                    <a
                      className="accent"
                      href={d.documentUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open{' '}
                      {d.documentUrl === 'https://foscos.fssai.gov.in/'
                        ? 'FoSCoS portal'
                        : 'submitted link'}{' '}
                      ↗
                    </a>
                  )}
                  {d.adminRemarks && <p>{d.adminRemarks}</p>}
                  <div className="vd-actions">
                    {d.status !== 'verified' &&
                      btn(
                        'Verify document',
                        subject,
                        url,
                        { status: 'verified' },
                        'adminRemarks'
                      )}
                    {d.status !== 'rejected' &&
                      btn(
                        'Reject document',
                        subject,
                        url,
                        { status: 'rejected' },
                        'adminRemarks'
                      )}
                    <button onClick={() => visit('stalls', d.vendorId)}>
                      View stall
                    </button>
                  </div>
                </article>
              );
            })
        : section === 'reports'
          ? complaints
              .filter((c) =>
                match(c.vendorId, c.title + ' ' + c.complaintCode, [
                  c.status,
                  unresolved.includes(c.status) ? 'Open' : '',
                ])
              )
              .map((c) => (
                <article className="vd-box" key={c.id}>
                  <small>
                    {name(c.vendorId)} · {c.complaintCode} · {c.status}
                  </small>
                  <h2>{c.title}</h2>
                  <p>{c.description}</p>
                  <p>
                    AI assessment · {c.aiSeverity} · {c.aiCredibilityScore}%
                    credibility
                    <br />
                    {c.aiPatternAnalysis} {c.aiRecommendation}
                  </p>
                  {c.vendorResponse && (
                    <p>Partner reply · {c.vendorResponse}</p>
                  )}
                  {c.adminResolutionNote && <p>{c.adminResolutionNote}</p>}
                  <div className="vd-actions">
                    {unresolved.includes(c.status) &&
                      ['resolved', 'dismissed', 'confirmed_violation'].map(
                        (s) => (
                          <span key={s}>
                            {btn(
                              s === 'resolved'
                                ? 'Resolve'
                                : s === 'dismissed'
                                  ? 'Dismiss'
                                  : 'Confirm violation & adjust ranking',
                              c.complaintCode,
                              'complaints/' + c.id + '/resolve',
                              { status: s },
                              'adminResolutionNote'
                            )}
                          </span>
                        )
                      )}
                  </div>
                </article>
              ))
          : section === 'reviews'
            ? reviews
                .filter((r) =>
                  match(r.vendorId, r.reviewText + ' ' + r.reviewCode, [
                    r.moderationStatus,
                  ])
                )
                .map((r) => (
                  <article className="vd-box" key={r.id}>
                    <small>
                      {r.reviewCode} · {r.moderationStatus}
                    </small>
                    <h2>
                      {name(r.vendorId)} · {r.overallRating}/5
                    </h2>
                    <p>{r.reviewText}</p>
                    <p>
                      AI score · {r.aiAuthenticityScore}/100 ·{' '}
                      {r.aiModerationNote}
                    </p>
                    <div className="vd-actions">
                      {['published', 'quarantined', 'rejected']
                        .filter((s) => s !== r.moderationStatus)
                        .map((s) => (
                          <span key={s}>
                            {btn(
                              s === 'published'
                                ? 'Publish'
                                : s === 'quarantined'
                                  ? 'Quarantine'
                                  : 'Reject',
                              r.reviewCode,
                              'reviews/' + r.id + '/moderate',
                              { moderationStatus: s },
                              'aiModerationNote'
                            )}
                          </span>
                        ))}
                    </div>
                  </article>
                ))
            : section === 'history'
              ? reviewAuditHistory
                  .filter((h) =>
                    match(
                      h.vendorId,
                      h.previousReviewText + ' ' + h.newReviewText,
                      []
                    )
                  )
                  .map((h) => (
                    <article className="vd-box" key={h.id}>
                      <small>{dateLabel(h.updatedAt)}</small>
                      <h2>{name(h.vendorId)}</h2>
                      <p>
                        Previous · {h.previousOverallRating}/5 ·{' '}
                        {h.previousReviewText}
                      </p>
                      <p>
                        Updated · {h.newOverallRating}/5 · {h.newReviewText}
                      </p>
                    </article>
                  ))
              : [];
  return (
    <div className="vd admin-space">
      <aside className="vd-rail">
        <button className="vd-logo" onClick={() => visit('')}>
          <img src="/mark.svg" alt="" />
          snackit
        </button>
        <span className="vd-kicker">Admin workspace</span>
        <nav>{nav(sections)}</nav>
        <nav className="vd-exit">{exit}</nav>
      </aside>
      <div className="vd-content">
        <header className="vd-head">
          <ShieldCheck />
          <div>
            <b>Admin workspace</b>
            <small>Snackit · Operations</small>
          </div>
          <button
            aria-label="Help"
            className="round"
            onClick={() => visit('help')}
          >
            <LifeBuoy size={19} />
          </button>
          <WorkspaceTools busy={busy} scope="admin" refresh={()=>reload()} />
        </header>
        <main className="vd-main" key={section}>
          <div className="vd-title">
            <h1>{active[0]}</h1>
            <span>
              {vendors.length} {vendors.length === 1 ? 'stall' : 'stalls'} ·{' '}
              {vendors.filter((v) => listing(v) === 'Published').length}{' '}
              published
            </span>
          </div>
          {error && !action && <p role="alert">{error}</p>}
          {notice && (
            <p role="status" className="green">
              {notice}
            </p>
          )}
          {!section ? (
            <>
              <section className="ops-hero">
                <ShieldCheck size={96} />
                <span className="vd-kicker">Partner approvals</span>
                <h2>
                  {pending.length
                    ? pending.length +
                      ' stall' +
                      (pending.length === 1 ? '' : 's') +
                      ' in review'
                    : 'All caught up'}
                </h2>
                <p>
                  Check owner identity and business documents before
                  publication.
                </p>
                <button
                  className="solid"
                  onClick={() =>
                    visit('stalls', '', pending.length ? 'Under review' : '')
                  }
                >
                  Review stalls <ChevronRight size={18} />
                </button>
              </section>
              <div className="vd-metrics">
                {queue.map((q) => (
                  <button key={q.key} onClick={() => visit(q.key, '', q.state)}>
                    <q.icon />
                    <span>{q.title}</span>
                    <strong>{q.count}</strong>
                  </button>
                ))}
              </div>
              <div className="vd-columns">
                <section className="vd-box">
                  <h2>Partner queue</h2>
                  {!pending.length && <p>No pending stalls.</p>}
                  {pending.slice(0, 6).map((v) => (
                    <button
                      className="vd-row"
                      key={v.vendorId}
                      onClick={() => visit('stalls', v.vendorId)}
                    >
                      <b>
                        {v.businessName}
                        <small>
                          {v.vendorId} · {v.locality}
                        </small>
                      </b>
                      <ChevronRight />
                    </button>
                  ))}
                </section>
                <section className="vd-box">
                  <h2>Reports to review</h2>
                  {!openReports.length && <p>No open reports.</p>}
                  {openReports.slice(0, 6).map((c) => (
                    <button
                      key={c.id}
                      className="vd-row"
                      onClick={() => visit('reports', c.complaintCode)}
                    >
                      <b>
                        {c.title}
                        <small>
                          {name(c.vendorId)} · {c.aiSeverity}
                        </small>
                      </b>
                      <ChevronRight />
                    </button>
                  ))}
                </section>
              </div>
            </>
          ) : section === 'help' ? (
            <section className="vd-box">
              <h2>Approve a new partner</h2>
              <p>
                1. Open Stalls and search by stall name or ID. Check the owner’s
                identity against their evidence before choosing Approve
                identity.
              </p>
              <p>
                2. Open Review documents. Verify the registration number
                independently. The FoSCoS link is a portal, not proof of
                registration. Reject mismatches with a reason.
              </p>
              <p>
                3. Select Verify document for the valid business certificate and
                confirm. Return to the stall to check for Published. The owner
                controls opening hours and the open switch.
              </p>
              <p>
                Reports let you record an investigation outcome. Check the
                evidence before applying a ranking penalty. Appeals are under
                Stalls. Review history contains previous versions of customer
                reviews.
              </p>
            </section>
          ) : (
            <>
              <div className="vd-toolbar">
                <label>
                  <Search size={18} />
                  <input
                    type="search"
                    placeholder="Search by stall, ID or text"
                    aria-label="Search records"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                {options[section] && (
                  <Choice
                    aria-label="Status"
                    value={status}
                    onChange={(e) => filter(e.target.value)}
                  >
                    <option value="">All statuses</option>
                    {options[section].map((s) => (
                      <option key={s} value={s}>
                        {s.replaceAll('_', ' ')}
                      </option>
                    ))}
                  </Choice>
                )}
                <button className="outline" onClick={() => visit(section)}>
                  Reset
                </button>
              </div>
              {rows.length ? (
                <div className="vd-columns">{rows}</div>
              ) : (
                <div className="vd-box">
                  <h2>No matching records</h2>
                  <p>Try a different search or reset your filters.</p>
                </div>
              )}
            </>
          )}
        </main>
      </div>
      <nav className="vd-bottom">
        {nav(sections.slice(0, 4))}
        <button onClick={() => expand(true)}>
          <Ellipsis size={20} />
          More
        </button>
      </nav>
      {more && (
        <Sheet title="Admin workspace" close={() => expand(false)}>
          <nav className="vd-more">
            {nav(sections.slice(4))}
            {exit}
          </nav>
        </Sheet>
      )}
      {action && (
        <Sheet
          title={action.title + '?'}
          close={() => {
            if (!busy) ask(null);
          }}
        >
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void reload(
                action,
                String(new FormData(e.currentTarget).get('note') || '')
              );
            }}
          >
            <b>{action.subject}</b>
            {action.note && (
              <label>
                Decision note
                <textarea
                  name="note"
                  maxLength={1500}
                  required={
                    action.body.status === 'rejected' ||
                    action.body.status === 'confirmed_violation'
                  }
                />
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <button disabled={busy} className="solid">
              <Check size={18} />
              Confirm decision
            </button>
            <button
              disabled={busy}
              type="button"
              className="outline"
              onClick={() => ask(null)}
            >
              Cancel
            </button>
          </form>
        </Sheet>
      )}
    </div>
  );
}
