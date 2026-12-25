export type Placement = 'header' | 'bio' | 'reviews' | 'dish' | 'reel';
export type Asset = {
  id: string;
  type: string;
  placement: Placement;
  theme?: 'plain'|'mango'|'mint'|'rose'|'night';
  caption: string;
  shape: 'rounded' | 'square' | 'circle' | 'wide';
  motion: 'none' | 'zoom' | 'float';
  autoplay: boolean;
  focus: number;
  zoom: number;
  dishId: number | null;
  visible: boolean;
};
export const mediaUrl = (vendorId: string, id: string) =>
  '/api/stall-media/' + encodeURIComponent(vendorId) + '/' + id;
export const galleryLimit=36;
export const dishLimit=6;
export const mediaLimit = 16 * 1024 * 1024;
