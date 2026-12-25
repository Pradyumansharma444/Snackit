import {WorkspaceTools} from './WorkspaceTools';
import { useState, useEffect, useRef } from 'react';
import {
  LayoutDashboard,
  Utensils,
  Store,
  MessageSquare,
  ChartNoAxesCombined,
  QrCode,

  ShieldCheck,
  Ellipsis,
  ArrowUpRight,
  LogOut,
  ChevronRight,
  Clock,
  Star,
  Footprints,
  MapPin,
  Eye,
  Check,
  ArrowRight,
} from 'lucide-react';
import { api } from '../lib/api';
import { Sheet } from './Shell';
import {
  listing,
  type Dashboard,
  dateLabel,
  type PanelProps,
} from './vendorModel';
import {
  VendorMenu,
  VendorStall,
  VendorApproval,
  VendorFeedback,
} from './VendorPanels';
import './vendor.css';
import './workspace.css';
import { VendorQR } from './QrStudio';
import { Marketing } from './Marketing';
import { Showcase } from './StallMedia';
import { Images, LifeBuoy, Power } from 'lucide-react';

const pages = [
  { path: '/vendor', title: 'Overview', icon: LayoutDashboard },
  { path: '/vendor/menu', title: 'Menu', icon: Utensils },
  { path: '/vendor/qr', title: 'QR code', icon: QrCode },
  { path: '/vendor/insights', title: 'Insights', icon: ChartNoAxesCombined },
  { path: '/vendor/marketing', title: 'Marketing', icon: Images },
  { path: '/vendor/help', title: 'Help', icon: LifeBuoy },
  { path: '/vendor/feedback', title: 'Feedback', icon: MessageSquare },
  { path: '/vendor/stall', title: 'Stall settings', icon: Store },
  { path: '/vendor/approval', title: 'Approvals', icon: ShieldCheck },
];
type Navigate = (path: string) => void;
export function VendorDashboard({
  path,
  go,
  signOut,
  onRefreshGlobalVendors,
}: {
  path: string;
  go: Navigate;
  signOut: () => void;
  onRefreshGlobalVendors: () => void;
}) {
  const current =
    pages.find((p) => p.path === path.toLowerCase().replace(/\/$/, '')) ||
    pages[0];
  const [data, show] = useState<Dashboard>();
  const [error, fail] = useState('');
  const [notice, notify] = useState('');
  const [busy, wait] = useState(false);
  const [more, expand] = useState(false);
  const addFirst = useRef(false);
  const errorNode = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorNode.current?.scrollIntoView({ block: 'center' });
  }, [error]);
  const lock = useRef(false);
  async function load() {
    try {
      show(await api('vendor/dashboard'));
      fail('');return true;
    } catch (e) {
      fail((e as Error).message);
    }
  }
  async function refresh() {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    const ok=await load();
    wait(false);
    lock.current = false;return ok;
  }
  useEffect(() => {
    void refresh();
  }, []);
  useEffect(() => {
    addFirst.current = false;
    expand(false);
    notify('');
    document.title = current.title + ' · Snackit Partners';
  }, [path]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(''), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  const save: PanelProps['save'] = async (
    endpoint,
    body,
    message,
    method = 'POST'
  ) => {
    if (lock.current) return false;
    lock.current = true;
    wait(true);
    fail('');
    notify('');
    try {
      if (body instanceof File) {
        const { authorizedFetch } = await import('../lib/api');
        const r = await authorizedFetch('/api/vendor/'+endpoint, {
          method: 'POST',
          body,
          headers: { 'Content-Type': 'application/octet-stream' },
          signal: AbortSignal.timeout(90000),
        });
        if (!r.ok)
          throw Error(
            (await r.json().catch(() => null))?.error ||
              'Upload failed. Please retry.'
          );
      } else
        await api('vendor/' + endpoint, { method, body: JSON.stringify(body) });
      notify(message);
      await load();
      onRefreshGlobalVendors();
      return true;
    } catch (e) {
      fail((e as Error).message);
      return false;
    } finally {
      lock.current = false;
      wait(false);
    }
  };
  if (!data)
    return (
      <div className="vd-loading">
        <img src="/mark.svg" width="54" alt="Snackit" />
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button className="solid" onClick={refresh} disabled={busy}>
              Try again
            </button>
            <button onClick={() => go('/home')}>Go home</button>
          </>
        ) : (
          <strong role="status">Opening your dashboard…</strong>
        )}
      </div>
    );
  const v = data.vendor;
  const state = listing(v);
  const props = { data, save, busy };
  const nav = (list: typeof pages) =>
    list.map((p) => (
      <button
        key={p.path}
        aria-current={current === p ? 'page' : undefined}
        onClick={() => {
          expand(false);
          go(p.path);
        }}
      >
        <p.icon size={20} />
        {p.title}
      </button>
    ));
  const exit = (
    <>
      <button onClick={() => go('/home')}>
        <ArrowUpRight size={19} />
        Open Snackit
      </button>
      <button onClick={signOut}>
        <LogOut size={19} />
        Log out
      </button>
    </>
  );
  const Panel = (
    {
      '/vendor/marketing': Marketing,
      '/vendor/help': PartnerHelp,
      '/vendor/qr': VendorQR,
      '/vendor/feedback': VendorFeedback,
      '/vendor/stall': VendorStall,
      '/vendor/approval': VendorApproval,
    } as Record<string, React.ComponentType<PanelProps>>
  )[current.path];
  return (
    <div className="vd">
      <aside className="vd-rail">
        <button className="vd-logo" onClick={() => go('/vendor')}>
          <img src="/mark.svg" alt="" />
          snackit
        </button>
        <span className="vd-kicker">Partner workspace</span>
        <nav aria-label="Workspace">{nav(pages)}</nav>
        <nav className="vd-exit">{exit}</nav>
        <div className="vd-account">
          <span>{data.user.name.slice(0, 1)}</span>
          <div>
            <b>{data.user.name}</b>
            <small>{v.vendorId}</small>
          </div>
        </div>
      </aside>
      <div className="vd-content">
        <header className="vd-head">
          <img src="/mark.svg" alt="Snackit" />
          <div>
            <b>{v.businessName}</b>
            <small>{v.locality}</small>
          </div>
          <button
            className="round vd-help"
            onClick={() => go('/vendor/help')}
            aria-label="Partner help"
          >
            <LifeBuoy size={18} />
          </button>
          <button
            className="vd-toggle stall-power"
            role="switch"
            aria-label="Stall open"
            aria-checked={v.isOpenNow}
            disabled={busy}
            onClick={() =>
              save(
                'profile',
                { isOpenNow: !v.isOpenNow },
                v.isOpenNow ? 'Stall closed' : 'Stall marked open',
                'PUT'
              )
            }
          >
            <Power size={16} />
            {v.isOpenNow ? 'Open' : 'Closed'}
          </button>
          <WorkspaceTools busy={busy} scope={v.vendorId} refresh={refresh} />
        </header>
        <main className="vd-main" key={current.path}>
          <div className="vd-title">
            <h1>{current.title}</h1>
            <button
              className="vd-status"
              data-state={state}
              onClick={() => go('/vendor/approval')}
            >
              <ShieldCheck size={16} />
              {state}
            </button>
          </div>
          {error && (
            <p ref={errorNode} role="alert">
              {error} <button onClick={refresh}>Reload dashboard</button>
            </p>
          )}
          {current.path === '/vendor/menu' ? (
            <VendorMenu {...props} adding={addFirst.current} />
          ) : Panel ? (
            <Panel {...props} />
          ) : current.path === '/vendor/insights' ? (
            <Insights data={data} />
          ) : (
            <Overview
              data={data}
              go={go}
              add={() => {
                addFirst.current = true;
                go('/vendor/menu');
              }}
            />
          )}
        </main>
      </div>
      <nav className="vd-bottom" aria-label="Partner navigation">
        {nav(pages.slice(0, 4))}
        <button
          onClick={() => expand(true)}
          aria-current={pages.indexOf(current) > 3 ? 'page' : undefined}
        >
          <Ellipsis size={20} />
          More
        </button>
      </nav>
      {more && (
        <Sheet title="Partner workspace" close={() => expand(false)}>
          <nav className="vd-more">
            {nav(pages.slice(4))}
            {exit}
          </nav>
        </Sheet>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
function Overview({
  data,
  go,
  add,
}: {
  data: Dashboard;
  go: Navigate;
  add: () => void;
}) {
  const { vendor: v, footfallMetrics: f, menuItems: items } = data;
  const published = listing(v) === 'Published';
  const ready = items.filter((i) => i.isAvailable).length;
  return (
    <>
      <section className="studio-hero">
        <div>
          <span className="vd-kicker">
            {v.isOpenNow ? 'Open now' : 'Currently closed'} · {v.openingTime} –{' '}
            {v.closingTime}
          </span>
          <h2>{v.businessName}</h2>
          <p>
            <MapPin size={16} />
            {v.address}
          </p>
          <button
            className="solid"
            onClick={items.length ? () => go('/vendor/menu') : add}
          >
            {items.length ? 'Manage menu' : 'Add your first dish'}{' '}
            <ArrowRight size={18} />
          </button>
        </div>
        <div className="studio-cover">
          <Showcase
            items={data.media}
            vendor={v.vendorId}
            placement="header"
            privateView
          >
            <img src="/food/photo-vada.webp" alt="" />
          </Showcase>
        </div>
        <button className="edit-cover" onClick={() => go('/vendor/marketing')}>
          <Images size={16} />
          Edit cover
        </button>
      </section>
      <div className="vd-metrics">
        <button onClick={() => go('/vendor/insights')}>
          <Footprints />
          <span>Visits · 24h</span>
          <strong>{f.dailyFootfall}</strong>
        </button>
        <button onClick={() => go('/vendor/menu')}>
          <Utensils />
          <span>Available dishes</span>
          <strong>
            {ready}
            <small> / {items.length}</small>
          </strong>
        </button>
        <button onClick={() => go('/vendor/feedback')}>
          <Star />
          <span>Customer rating</span>
          <strong>
            {data.reputation.publicOverallRating || '—'}
            <small> / 5</small>
          </strong>
        </button>
        <button onClick={() => go('/vendor/insights')}>
          <Eye />
          <span>Profile views</span>
          <strong>{data.engagementMetrics.profileViews}</strong>
        </button>
      </div>
      <div className="vd-columns">
        <section className="vd-box">
          <h2>Listing status</h2>
          <p>
            {published
              ? 'Your stall is visible in Snackit.'
              : 'Your stall stays private until both checks are approved. You can prepare your menu now.'}
          </p>
          {[
            ['Identity', v.identityVerificationStatus],
            ['Business documents', v.documentVerificationStatus],
          ].map(([name, status]) => (
            <button
              key={name}
              className="vd-row"
              onClick={() => go('/vendor/approval')}
            >
              {status === 'verified' ? <Check /> : <Clock />}
              <b>{name}</b>
              <small>{status.replaceAll('_', ' ')}</small>
              <ChevronRight />
            </button>
          ))}
        </section>
        <section className="vd-box">
          <h2>Quick actions</h2>
          {pages
            .filter((p) =>
              [
                '/vendor/marketing',
                '/vendor/qr',
                '/vendor/feedback',
                '/vendor/stall',
              ].includes(p.path)
            )
            .map((p) => (
              <button
                key={p.path}
                className="vd-row"
                onClick={() => go(p.path)}
              >
                <p.icon />
                <b>{p.path === '/vendor/qr' ? 'View stall QR' : p.title}</b>
                <ChevronRight />
              </button>
            ))}
        </section>
      </div>
    </>
  );
}
function Insights({ data }: { data: Dashboard }) {
  const { footfallMetrics: f, engagementMetrics: e, reputation: r } = data;
  const dishes = data.menuItems
    .filter((i) => i.searchSelectCount > 0)
    .sort((a, b) => b.searchSelectCount - a.searchSelectCount)
    .slice(0, 5);
  function stats(title: string, items: Record<string, string | number>) {
    return (
      <section className="vd-box">
        <h2>{title}</h2>
        {Object.entries(items).map(([key, value]) => (
          <div className="vd-row" key={key}>
            <b>{key}</b>
            {value}
          </div>
        ))}
      </section>
    );
  }
  return (
    <div className="vd-columns">
      {stats('Verified visits', {
        'Last 24 hours': f.dailyFootfall,
        'Last 7 days': f.weeklyFootfall,
        'Last 30 days': f.monthlyFootfall,
        'All visits': f.totalVerifiedVisits,
        'Unique customers': f.uniqueVisitingCustomers,
        'Returning customers': f.returningCustomers,
      })}
      <section className="vd-box">
        <h2>Discovery</h2>
        {(
          [
            ['Profile views', e.profileViews],
            ['Search matches', e.searchHits],
            ['Directions', e.directionRequests],
          ] as const
        ).map(([name, count]) => (
          <div key={name} className="vd-bar">
            <b>{name}</b>
            {count}
            <progress
              value={count}
              max={Math.max(
                1,
                e.profileViews,
                e.searchHits,
                e.directionRequests
              )}
            />
          </div>
        ))}
        <h3>Top dishes in search</h3>
        {dishes.length ? (
          dishes.map((i) => (
            <div className="vd-row" key={i.id}>
              <b>{i.name}</b>
              {i.searchSelectCount}
            </div>
          ))
        ) : (
          <p>Dish selections will appear here.</p>
        )}
      </section>
      {stats('Ratings out of 5', {
        Overall: r.publicOverallRating || '—',
        Taste: r.tasteAvg || '—',
        Cleanliness: r.customerObservedCleanlinessAvg || '—',
        Service: r.serviceAvg || '—',
        Value: r.valueAvg || '—',
        'Discovery score': r.internalDiscoveryScore,
        'Confirmed issues': r.confirmedViolationCount,
      })}
      <section className="vd-box">
        <h2>Recent check-ins</h2>
        {f.recentVisits.length ? (
          f.recentVisits.map((i) => (
            <div className="vd-row" key={i.id}>
              <b>
                {i.visitCode}
                <small>{dateLabel(i.visitedAt)}</small>
              </b>
              {Math.round(i.distanceMetersAtScan)} m
            </div>
          ))
        ) : (
          <p>
            No verified visits yet. Place your QR at the counter after approval.
          </p>
        )}
        <p>{r.reputationExplanation}</p>
      </section>
    </div>
  );
}
function PartnerHelp() {
  const topics = [
    [
      'How do I get listed?',
      'Open Approvals to see identity and document checks. An admin must approve both. If a document is rejected, read the remarks and submit the correct number and evidence. Refresh to check progress.',
    ],
    [
      'How do I add a dish?',
      'Open Menu → Add dish. Choose a category or create one, enter the price in rupees and mark availability. Use Duplicate for a variation. Use the stock switch to pause a dish without deleting it.',
    ],
    [
      'How do I promote a special?',
      'Open Menu, add or edit a dish and fill Offer. Upload up to six photos. Select a thumbnail to adjust its style, then choose Make cover. Save the dish to publish the photos. Removed photos stay private in Marketing.',
    ],
    [
      'How do I change the header or add a video?',
      'In Marketing, choose a banner, gallery or video reel before uploading. Reels appear after customer reviews. Choose a shape, theme and animation for photos. Publish to show it on your approved stall page. Autoplay is muted and depends on device settings. Unpublish to return it to drafts.',
    ],
    [
      'Where can I change the theme or refresh timer?',
      'Open Dashboard settings beside Refresh. Choose Light, Dark or System and a refresh interval. The timer pauses while you edit or switch tabs.'
    ],[
      'How do I set up QR check-ins?',
      'Choose a theme or upload a background in QR code. Drag the QR to position it, choose a pattern and colours, wait for the scan check, then download or print your stand. Test a printed copy at your stall with a customer account. Customers can scan or enter the four digits printed on the stand after selecting your stall. Both methods require location after approval.',
    ],
    [
      'How do I open or close my stall?',
      'Use the power switch at the top. Opening hours are displayed separately. Edit them under Stall settings and confirm the map pin at your counter.',
    ],
    [
      'Where do I see results?',
      'Insights shows visits, repeat customers, searches and directions. Open Feedback to respond to customer reviews and reports.',
    ],
  ];
  return (
    <section className="vd-box help-topics">
      <h2>Partner guide</h2>
      {topics.map(([title, text], i) => (
        <details key={title} open={i === 0}>
          <summary>{title}</summary>
          <p>{text}</p>
        </details>
      ))}
    </section>
  );
}
