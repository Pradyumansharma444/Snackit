import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dietMenus, entries, type Stall } from '../model.ts';
import { filterVendorsForDiscovery } from './platformLogic.ts';

test('Food choices filter mixed menus before pricing and exclude sold out dishes', () => {
  const stalls = [
    {
      vendorId: 'mixed',
      latitude: 19,
      longitude: 72,
      isPureVeg: false,
      menuItems: [
        { id: 1, isVeg: true, price: 35, isAvailable: true },
        { id: 2, isVeg: false, price: 80, isAvailable: true },
        { id: 3, isVeg: false, price: 20, isAvailable: false },
      ],
    },
    {
      vendorId: 'veg',
      latitude: 19,
      longitude: 72,
      isPureVeg: true,
      menuItems: [{ id: 4, isVeg: true, price: 20, isAvailable: true }],
    },
  ] as Stall[];
  const select = (diet: Parameters<typeof dietMenus>[1]) =>
    filterVendorsForDiscovery(dietMenus(stalls, diet), {
      userLat: 19,
      userLng: 72,
    });
  assert.deepEqual(
    entries(select('veg'))
      .map((e) => e.item.id)
      .sort(),
    [1, 4]
  );
  assert.deepEqual(
    entries(select('pure_veg')).map((e) => e.item.id),
    [4]
  );
  assert.deepEqual(
    entries(select('non_veg')).map((e) => e.item.id),
    [2]
  );
  assert.equal(
    select('non_veg').find((s) => s.vendorId === 'mixed')?.lowestMenuPrice,
    80
  );
  assert.equal(entries(select('all')).length, 3);
});
