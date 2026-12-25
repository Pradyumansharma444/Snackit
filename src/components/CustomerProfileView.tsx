import { Choice } from './Choice';
import { lazy, Suspense, useEffect, useState } from 'react';
import {
  UserRound,
  Heart,
  History,
  LogOut,
  ArrowRight,
  MessageSquare,
  Store,
  ChevronRight,
  LifeBuoy,
  Star,
  ScanLine,
  Flag,
} from 'lucide-react';
import { api, post } from '../lib/api';
import { Actions, Identity, Vendor } from '../model';
import { Back, Empty, Sheet } from './Shell';
import { Appearance } from './Appearance';
import { Feedback } from './ProductAndStorePages';
const Edit = lazy(() =>
  import('./AuthAndOnboardingFlow').then((m) => ({ default: m.ProfileForm }))
);
function Activity({ a, page, rev }: { a: Actions; page: string; rev: number }) {
  const [data, set] = useState<any>(),
    [error, fail] = useState(''),
    [tab, select] = useState(page === 'help' ? 'complaints' : 'visits');
  useEffect(() => {
    let stop = false;
    api('customer/activity')
      .then((r) => {
        if (!stop) set(r);
      })
      .catch((e) => {
        if (!stop) fail(e.message);
      });
    return () => {
      stop = true;
    };
  }, [rev]);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p className="muted">Loading activity…</p>;
  return (
    <section className="panel">
      <div className="switch">
        {['visits', 'reviews', 'complaints'].map((t, i) => (
          <button key={t} aria-pressed={tab === t} onClick={() => select(t)}>
            {['Visits', 'Reviews', 'Reports'][i]} ({data[t].length})
          </button>
        ))}
      </div>
      {!data[tab].length && (
        <Empty
          title={
            tab === 'visits'
              ? 'Your first stop awaits'
              : tab === 'reviews'
                ? 'No reviews yet'
                : 'No reports yet'
          }
          note={
            tab === 'complaints'
              ? 'Updates on your reports will appear here.'
              : 'Scan the Snackit QR code at a stall to record a visit and unlock reviews.'
          }
          action="Explore stalls"
          onClick={() => a.go('/menu')}
        />
      )}
      {data[tab].map((r: any) => (
        <div key={r.id} className="activity">
          <button
            className="text-btn"
            onClick={() => a.go('/store/' + r.vendorId)}
          >
            {r.vendorName}
            <ChevronRight />
          </button>
          <small>
            {new Date(r.visitedAt || r.createdAt).toLocaleDateString('en-IN', {
              dateStyle: 'medium',
            })}{' '}
            · {r.visitCode || r.reviewCode || r.complaintCode}
          </small>
          {r.reviewText && (
            <p>
              {r.overallRating}/5 · {r.reviewText}
            </p>
          )}
          {r.status && (
            <p>
              {r.title} · {r.status.replaceAll('_', ' ')}
            </p>
          )}
          {(r.vendorReply || r.vendorResponse) && (
            <p>Stall reply · {r.vendorReply || r.vendorResponse}</p>
          )}
          {r.adminResolutionNote && <p>{r.adminResolutionNote}</p>}
        </div>
      ))}
    </section>
  );
}
function AppReview({ close }: { close: () => void }) {
  const [error, fail] = useState(''),
    [state, set] = useState('');
  return (
    <Sheet title="Rate Snackit" close={close}>
      {state === 'done' ? (
        <p>Thanks for sharing your experience.</p>
      ) : (
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.currentTarget));
            try {
              set('sending');
              await post('website-reviews', data);
              set('done');
            } catch (e) {
              fail((e as Error).message);
              set('');
            }
          }}
        >
          <label>
            Rating
            <Choice name="rating">
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} / 5
                </option>
              ))}
            </Choice>
          </label>
          <label>
            Public review
            <textarea
              required
              minLength={5}
              maxLength={1000}
              name="reviewText"
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="solid" disabled={!!state}>
            Submit review
          </button>
        </form>
      )}
    </Sheet>
  );
}
export default function Account({
  a,
  page,
  signOut,
  vendors,
  update,
}: {
  a: Actions;
  page: string;
  signOut: () => void;
  vendors: Vendor[];
  update: (s: Identity) => void;
}) {
  const [modal, open] = useState(''),
    [vendor, choose] = useState(''),
    [rev, bump] = useState(0);
  const close = () => open('');
  const s = a.identity,
    user = s?.user,
    v = vendors.find((item) => item.vendorId === vendor);
  const go = (path: string) => a.go('/' + path);
  const links = [
    ['saved', 'Saved stalls', Heart],
    ['visits', 'Visits & reviews', History],
    ['help', 'Help & feedback', LifeBuoy],
    ['partner-onboarding', 'Partner with us', Store],
  ] as const;
  const activity = !!s?.customerId && !!user?.onboardingCompleted && !a.sample;
  return (
    <div className="wrap subpage narrow">
      <Back
        a={a}
        title={
          page === 'profile'
            ? 'My account'
            : page === 'visits'
              ? 'My visits'
              : 'Help & feedback'
        }
      />
      <div className="stack">
        {page === 'profile' && (
          <>
            <section className="account-head">
              <UserRound size={39} />
              <div>
                <h2>{user ? user.name : 'Welcome to Snackit'}</h2>
                <p>
                  {user
                    ? user.phone || user.email
                    : 'Save your favourite stalls and keep track of visits.'}
                </p>
                {s?.customerId && <small>{s.customerId}</small>}
              </div>
              {!user ? (
                <button className="solid" onClick={a.login}>
                  Log in <ArrowRight size={18} />
                </button>
              ) : user.role === 'customer' ? (
                <button className="outline" onClick={() => open('edit')}>
                  Edit profile
                </button>
              ) : (
                <button className="solid" onClick={() => go(user.role)}>
                  Dashboard
                </button>
              )}
            </section>
            <Appearance />
            <section className="panel">
              {links
                .filter(
                  ([p]) =>
                    p !== 'partner-onboarding' ||
                    !user ||
                    user.role === 'customer'
                )
                .map(([path, label, Icon]) => (
                  <button
                    className="rowlink"
                    key={path}
                    onClick={() => go(path)}
                  >
                    <Icon />
                    {label}
                    <ChevronRight />
                  </button>
                ))}
              {user && (
                <button className="rowlink accent" onClick={signOut}>
                  <LogOut />
                  Log out
                </button>
              )}
            </section>
          </>
        )}
        {page === 'help' && (
          <>
            <section className="panel stack">
              <h2>How can we help?</h2>
              <div>
                <button className="rowlink" onClick={() => go('faq')}>
                  <LifeBuoy />
                  Frequently asked questions
                  <ChevronRight />
                </button>
                <button className="rowlink" onClick={() => go('contact')}>
                  <MessageSquare />
                  Contact support
                  <ChevronRight />
                </button>
                <button
                  className="rowlink"
                  onClick={() => (user ? open('rate') : a.login())}
                >
                  <Star />
                  Rate Snackit
                  <ChevronRight />
                </button>
              </div>
              <div className="form">
                <label>
                  Report a problem at a stall
                  <Choice
                    disabled={!activity}
                    value={vendor}
                    onChange={(e) => choose(e.target.value)}
                  >
                    <option value="">Choose a stall</option>
                    {vendors.map((i) => (
                      <option key={i.vendorId} value={i.vendorId}>
                        {i.businessName}
                      </option>
                    ))}
                  </Choice>
                </label>
                {activity ? (
                  <button
                    disabled={!v}
                    className="solid"
                    onClick={() => open('report')}
                  >
                    <Flag size={17} />
                    Report an issue
                  </button>
                ) : user ? (
                  <p className="muted">
                    Reports need a customer account and live menu data.
                  </p>
                ) : (
                  <button className="solid" onClick={a.login}>
                    Log in to report an issue
                  </button>
                )}
              </div>
            </section>
          </>
        )}
        {page === 'visits' && !activity && (
          <Empty
            title={user ? 'Visit history unavailable' : 'Remember every stop'}
            note={
              user
                ? 'Visit history requires a customer account and a live connection.'
                : 'Log in to view check-ins, reviews and reports.'
            }
            action={user ? 'Back to account' : 'Log in'}
            onClick={user ? () => go('profile') : a.login}
          />
        )}
        {page !== 'profile' && activity && (
          <Activity a={a} page={page} rev={rev} />
        )}
        {modal === 'report' && v && (
          <Feedback
            v={v}
            close={close}
            report
            refresh={() => {
              bump((n) => n + 1);
              a.refresh();
            }}
          />
        )}
        {modal === 'rate' && <AppReview close={close} />}
        {modal === 'edit' && s && (
          <Sheet title="Edit your profile" close={close}>
            <Suspense fallback="Loading…">
              <Edit
                identity={s}
                done={(i) => {
                  update(i);
                  close();
                }}
              />
            </Suspense>
          </Sheet>
        )}
      </div>
    </div>
  );
}
