import type { MenuItemRecord } from './utils/platformLogic';
export type Location = {
  label: string;
  area: string;
  lat: number;
  lng: number;
};
export const locations: Location[] = [
  {
    area: 'Kandivali East',
    label: 'Thakur Village, Mumbai',
    lat: 19.2063,
    lng: 72.8746,
  },
  {
    area: 'Janupada',
    label: 'NG SunCity, Kandivali East',
    lat: 19.2086,
    lng: 72.8765,
  },
  {
    area: 'Malad West',
    label: 'Link Road, Mumbai',
    lat: 19.1865,
    lng: 72.8485,
  },
  {
    area: 'Kandivali West',
    label: 'Kandivali Station, Mumbai',
    lat: 19.2045,
    lng: 72.8512,
  },
  {
    area: 'Thakur Complex',
    label: '90 Feet Road, Kandivali East',
    lat: 19.2118,
    lng: 72.8694,
  },
];
export type Dish = MenuItemRecord;
export interface Stall {
  vendorId: string;
  businessName: string;
  address: string;
  locality: string;
  latitude: number;
  longitude: number;
  phone?: string;
  description: string;
  category: string;
  cuisine: string;
  coverImageUrl: string;
  media?: import('./media').Asset[];
  menuItems: Dish[];
  isPureVeg: boolean;
  isOpenNow: boolean;
  openingTime: string;
  closingTime: string;
  menuLastUpdatedAt?: string;
  isFavourite: boolean;
  reputationScore: number;
  documentVerificationStatus?: string;
  reputation?: {
    verifiedReviewCount: number;
    publicOverallRating: number;
    customerObservedCleanlinessAvg: number;
  };
  reviews: any[];
  customerEligibility?: { hasVerifiedVisit: boolean; existingReview?: any };
  customerWarningBanner?: string;
  geofenceRadiusMeters?: number;
}
export type Vendor = Stall & {
  distanceKm: number;
  walkingMinutes: number;
  drivingMinutes: number;
  lowestMenuPrice: number | null;
};
export type Entry = { item: Dish; vendor: Vendor };
export type Identity = {
  user: {
    uid: string;
    name: string;
    email: string;
    phone?: string;
    role: 'customer' | 'admin' | 'vendor';
    age?: number;
    onboardingCompleted: boolean;
  };
  customerId?: string;
  customerProfile?: { preferredBudgetMax: number; dietaryPreference: string };
  vendorId?: string;
};
export type Diet = 'all' | 'veg' | 'non_veg' | 'pure_veg';
export function dietMenus(list: Stall[], diet: Diet) {
  if (diet === 'all') return list;
  return list.map((v) => ({
    ...v,
    menuItems: v.menuItems.filter((d) =>
      diet === 'non_veg'
        ? d.isVeg === false
        : d.isVeg === true && (diet !== 'pure_veg' || v.isPureVeg)
    ),
  }));
}
export interface Actions {
  diet: Diet;
  chooseDiet: (v: Diet) => void;
  go: (path: string) => void;
  back: () => void;
  save: (v: Vendor) => void;
  store: (v: Vendor) => void;
  dish: (e: Entry) => void;
  route: (v: Vendor) => void;
  checkIn: (v: Vendor) => void;
  login: () => void;
  refresh: () => void;
  identity: Identity | null;
  sample: boolean;
  location: Location;
}
export function distance(v: Vendor) {
  return v.distanceKm < 1
    ? Math.round(v.distanceKm * 1000) + ' m'
    : v.distanceKm.toFixed(1) + ' km';
}
export function shortName(v: Vendor) {
  return v.businessName.split(' — ').at(-1)!;
}
export function entries(vendors: Vendor[]): Entry[] {
  return vendors.flatMap((vendor) =>
    vendor.menuItems
      .filter((item) => item.isAvailable)
      .map((item) => ({ item, vendor }))
  );
}
