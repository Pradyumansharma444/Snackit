import { useEffect, useState } from 'react';
import type { InfoPageSlug as InfoRouteSlug } from '../utils/platformLogic';
import { Actions } from '../model';
import { api } from '../lib/api';
import { Back } from './Shell';
const INFO_PAGES_CONTENT: Record<
  InfoRouteSlug,
  {
    badge: string;
    title: string;
    subtitle: string;
    pathLabel: string;
    sections: Array<{ heading: string; body: string; bullets?: string[] }>;
  }
> = {
  about: {
    badge: 'About Snackit',
    title: 'Discover local street food',
    subtitle:
      'Connecting food lovers directly with authentic neighbourhood street-food stalls, homely dabbas, and regional kitchens at 100% real counter prices.',
    pathLabel: '/about',
    sections: [
      {
        heading: 'Why We Built Snackit',
        body: 'Across Mumbai and Indian cities, millions of daily commuters and residents rely on iconic street-food stalls and local dabba kitchens. Delivery apps inflate a ₹18 Vada Pav to ₹65 with packaging, platform fees, and surge charges—while many small stalls are invisible online. Snackit solves this by giving you live street-level menus, verified hygiene scores, and a direct walking path straight to the stall.',
        bullets: [
          '100% Real Counter Prices — zero middleman markup or hidden fees.',
          'GPS-Geofenced QR Check-Ins — only customers who physically visit a stall can publish a review.',
          'Transparent Hygiene & FSSAI Verification — view customer-observed cleanliness ratings before you step out.',
        ],
      },
      {
        heading: 'How Our Trust Engine Works',
        body: 'Unlike anonymous review boards where competitors can spam 1-star ratings, Snackit requires a physical QR scan inside the vendor’s configured GPS radius. Every customer gets one permanent Customer ID (CUST-XXXX) and maintains one active, auditable review per stall.',
      },
    ],
  },
  terms: {
    badge: 'Legal & Governance',
    title: 'Terms of Service',
    subtitle:
      'Clear rules governing customer discovery, GPS-verified QR check-ins, single-review integrity, and partner vendor listings on Snackit.',
    pathLabel: '/terms',
    sections: [
      {
        heading: '1. Platform Role & Direct-to-Stall Discovery',
        body: 'Snackit operates as a hyperlocal discovery, routing, and visit-verification platform. Customers pay vendors directly at the physical stall counter. Snackit does not add markups to vendor menu prices.',
        bullets: [
          'Vendors are responsible for keeping their counter prices and open/closed status accurate.',
          'Menus not updated within 14 days are automatically labeled with a freshness notice.',
        ],
      },
      {
        heading: '2. Visit-Verified Review Policy',
        body: 'To protect both customers and honest street-food vendors, reviews on Snackit are strictly tied to a verified physical visit recorded via our QR + GPS geofence check-in system.',
        bullets: [
          'One Active Review Per Stall: Submitting a new review for a stall you previously reviewed updates your existing review and logs an audit entry.',
          'Zero Defamation Guarantee: Unverified single complaints trigger an internal governance review rather than slashing a vendor’s public score without investigation.',
        ],
      },
      {
        heading: '3. Partner Stall Obligations',
        body: 'Registered Partner Vendors (VEND-XXXX) agree to display their official Snackit QR code at their counter, maintain valid FSSAI/municipal hygiene standards, and respond constructively to customer complaints.',
      },
    ],
  },
  privacy: {
    badge: 'Data Protection',
    title: 'Privacy Policy',
    subtitle:
      'How Snackit protects your phone number, GPS proximity checks, and verified visit history.',
    pathLabel: '/privacy',
    sections: [
      {
        heading: '1. Location Data Usage',
        body: 'Directions uses GPS while the page is visible. Google Maps receives the origin and destination for directions when configured. Otherwise OpenStreetMap serves the map tiles and FOSSGIS receives and logs route endpoints to calculate walking and driving routes. If you decline location access, the map uses your selected area. Check-in separately uses GPS to confirm proximity to the stall.',
      },
      {
        heading: '2. Permanent Customer Identity (CUST-ID)',
        body: 'Your mobile number and account profile are mapped to a single deterministic Customer ID so your saved stalls, visit history, and reviews remain unified across devices.',
      },
      {
        heading: '3. Database Security',
        body: 'Reviews, reports and profile records are stored in PostgreSQL. Access depends on your account role.',
      },
    ],
  },
  team: {
    badge: 'Our Team',
    title: 'The People Behind Snackit',
    subtitle:
      'Engineers, street-food enthusiasts, and urban cartographers mapping Mumbai’s culinary heartbeat.',
    pathLabel: '/team',
    sections: [
      {
        heading: 'Hyperlocal Field & Engineering Team',
        body: 'Headquartered in Mumbai, our team walks every neighbourhood in Kandivali, Bandra, Colaba, Malad, and Navi Mumbai to onboard authentic stalls, verify FSSAI certificates, and place weatherproof QR check-in stands.',
        bullets: [
          'Product & Cartography — Building instant Direct-to-Store walking navigation.',
          'Trust & Food Safety Governance — Auditing vendor hygiene documents and resolving customer escalations.',
          'Partner Empowerment — Helping family-run stalls and dabba kitchens grow daily footfall without paying 30% aggregator commissions.',
        ],
      },
    ],
  },
  locations: {
    badge: 'Coverage Zones',
    title: 'Active Hubs & Office Locations',
    subtitle:
      'Currently live across major Mumbai & Maharashtra street-food corridors.',
    pathLabel: '/locations',
    sections: [
      {
        heading: 'Mumbai Western & Central Suburbs',
        body: 'Kandivali East (Thakur Village & Janupada), Malad Link Road, Goregaon, Andheri West, Bandra Linking Road, Dadar TT, and Colaba Causeway.',
      },
      {
        heading: 'Navi Mumbai & Thane Corridors',
        body: 'Vashi Sector 17, Belapur CBD, Nerul, Kharghar, and Thane Station Road.',
      },
      {
        heading: 'Regional Headquarters',
        body: 'Snackit Labs, Maharashtra / Mumbai Hub — Phone: +91 22 4077 2222 · Toll-Free: 1800 425 2228.',
      },
    ],
  },
  contact: {
    badge: 'Get In Touch',
    title: 'Contact Snackit Support & Partner Desk',
    subtitle:
      'Reach our Mumbai operations desk for customer support, stall onboarding, or governance inquiries.',
    pathLabel: '/contact',
    sections: [
      {
        heading: 'Support contacts',
        body: 'Contact us about a listing, an account issue or stall registration.',
        bullets: [
          'Mumbai Desk: +91 22 4077 2222',
          'Toll-Free Support: 1800 425 2228',
          'Official Email: info@snackit.in',
          'Select a stall in Help to submit a report.',
        ],
      },
    ],
  },
  pricing: {
    badge: 'Zero Markup Promise',
    title: 'Snackit Pricing & Partner Plans',
    subtitle:
      '100% free for customers. Zero commission on food sales for street-food vendors.',
    pathLabel: '/pricing',
    sections: [
      {
        heading: 'For Customers: Always ₹0 Platform Fee',
        body: 'Browsing nearby stalls, viewing real counter menus, getting live walking routes, scanning QR check-ins, and using the Help complaint assistant are 100% free for all customers.',
      },
      {
        heading: 'For Street-Food Vendors: 0% Commission',
        body: 'Unlike delivery aggregators that take 28%–35% per order, Snackit charges 0% commission. Vendors keep 100% of their counter revenue and receive a free verified digital menu and QR check-in stand.',
      },
    ],
  },
  'how-it-works': {
    badge: 'Platform Guide',
    title: 'How Snackit Works in 4 Simple Steps',
    subtitle:
      'From craving hot Vada Pav to standing at the cleanest verified stall near you in minutes.',
    pathLabel: '/how-it-works',
    sections: [
      {
        heading: 'Step-by-Step Customer Flow',
        body: 'Snackit is designed for speed, price honesty, and physical verification:',
        bullets: [
          '1. Set Your Location: Pick your neighbourhood or use live GPS to see stalls within walking distance.',
          '2. Compare Real Counter Menus: Check item prices (starting at ₹12–₹18), FSSAI status, and cleanliness scores.',
          '3. Open Directions to view walking and driving options.',
          '4. Check in at the counter. When you arrive within the check-in area of the stall, scan the vendor’s QR code to log your verified visit and unlock review privileges.',
        ],
      },
    ],
  },
  faq: {
    badge: 'Help Center',
    title: 'Frequently Asked Questions',
    subtitle:
      'Everything you need to know about discovering nearby stalls, QR check-ins, and submitting reviews.',
    pathLabel: '/faq',
    sections: [
      {
        heading: 'How do I visit a stall?',
        body: 'Set your area or use your current location. Open a dish or stall and tap Directions for a walking or driving route.',
      },
      {
        heading: 'Where do I pay?',
        body: 'Pay at the counter. Confirm prices and payment options with the stall before ordering.',
      },
      {
        heading: 'How do I write a review?',
        body: 'Sign in, open the stall and tap Check in. Scan its QR code at the counter and allow location access. You can then publish or edit one review per stall.',
      },
      {
        heading: 'How accurate are walking times?',
        body: 'Menu cards estimate walking time from straight-line distance. Actual routes can take longer. Open Directions to check the route.',
      },
      {
        heading: 'How do I report an issue?',
        body: 'Open Help, choose the stall, and submit your report. Check the Reports tab for replies.',
      },
      {
        heading: 'Can I install Snackit?',
        body: 'Choose Install app in the footer or the account menu. You can browse sample menus offline after installation. Accounts, directions and check-ins need connectivity.',
      },
    ],
  },
};

export default function Info({ a, slug }: { a: Actions; slug: InfoRouteSlug }) {
  const page = INFO_PAGES_CONTENT[slug];
  const [reviews, set] = useState<any[]>([]);
  useEffect(() => {
    if (slug === 'about' && !a.sample)
      api('website-reviews', {}, false)
        .then((data) => set(data.reviews || []))
        .catch(() => {});
  }, [slug, a.sample]);
  return (
    <div className="wrap narrow subpage">
      <Back a={a} title={page.badge} />
      <div className="stack">
        <div className="account-head">
          <div>
            <h2>{page.title}</h2>
            <p>{page.subtitle}</p>
          </div>
        </div>
        {page.sections.map((s) => (
          <details
            key={s.heading}
            className="panel prose"
            open={slug !== 'faq'}
          >
            <summary>{s.heading}</summary>
            <p>{s.body}</p>
            {s.bullets && (
              <ul>
                {s.bullets.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </details>
        ))}
        {reviews.length > 0 && (
          <section className="panel">
            <h2>What people say</h2>
            {reviews.slice(0, 6).map((r) => (
              <div className="activity" key={r.id}>
                <b>
                  {r.userName} · {r.rating}/5
                </b>
                <p>{r.reviewText}</p>
              </div>
            ))}
          </section>
        )}
        <div className="inline-actions">
          <button className="solid" onClick={() => a.go('/help')}>
            Help & feedback
          </button>
          <button className="outline" onClick={() => a.go('/home')}>
            Go home
          </button>
        </div>
      </div>
    </div>
  );
}
