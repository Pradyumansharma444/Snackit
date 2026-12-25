import type { getVendorDashboardAnalytics } from '../db/repository';
type Analytics = Awaited<ReturnType<typeof getVendorDashboardAnalytics>>;
export type Dashboard = Omit<Analytics, 'vendor'> & {
  vendor: Omit<
    Analytics['vendor'],
    'qrTokenSecret' | 'aadhaarNumber' | 'panNumber'
  >;
  user: { name: string; phone: string | null };
  qrDataUrl: string;
  manualCode: string;
  media?: import('../media').Asset[];
};
export type Dish = Dashboard['menuItems'][number];
export type PanelProps = {
  data: Dashboard;
  busy: boolean;
  save: (
    path: string,
    body: unknown,
    message: string,
    method?: 'POST' | 'PUT' | 'DELETE'
  ) => Promise<boolean>;
};
export function listing(v: Dashboard['vendor']) {
  const states = [v.identityVerificationStatus, v.documentVerificationStatus];
  return states.every((s) => s === 'verified')
    ? 'Published'
    : states.includes('rejected')
      ? 'Needs attention'
      : 'Under review';
}
export const dateLabel = (date: Date) =>
  new Date(date).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
export const categories = [
  'Vada Pav & Snacks',
  'Chai & Beverages',
  'Thali & Meals',
  'South Indian',
  'Chinese & Fast Food',
  'Desserts & Sweets',
  'Street Specials',
];
export const documents = {
  fssai_registration: 'FSSAI registration',
  street_vending_certificate: 'Street vending certificate',
  municipal_trade_license: 'Municipal trade licence',
  identity_proof: 'Identity proof',
};
