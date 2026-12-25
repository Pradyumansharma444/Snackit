import type { RefObject } from 'react';
import type { Vendor } from '../model';
import type { Point, Road } from '../utils/directions';
export const point = (v: Vendor) => ({ lat: v.latitude, lng: v.longitude });
export type MapControls = {
  fit: () => void;
  all: () => void;
  locate: () => void;
};
export type CanvasProps = {
  v: Vendor;
  vendors: Vendor[];
  here: Point;
  fix: (Point & { accuracy: number }) | null;
  result?: Road;
  updating: boolean;
  select: (id: string | null) => void;
  tileError: (failed: boolean) => void;
  controls: RefObject<MapControls | null>;
  following: RefObject<boolean>;
  trackUser: RefObject<boolean>;
};
