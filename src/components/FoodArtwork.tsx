import { useState } from 'react';
const photos: Record<string, string> = {
  samosa: 'samosa',
  sandwich: 'sandwich',
  frankie: 'frankie',
  momos: 'momos',
  dabeli: 'dabeli',
  misal: 'misal',
  bhajiya: 'bhajiya',
  medu: 'medu',
  panipuri: 'panipuri',
  vada: 'vada',
  chai: 'cutting',
  dosa: 'masala',
  thali: 'thali',
  chaat: 'mumbai',
  biryani: 'dum',
};
export const foods = [
  { label: 'Vada Pav', key: 'vada', match: /vada[ _]pav|batata vada/i },
  { label: 'Biryani', key: 'biryani', match: /biryani|pulao/i },
  { label: 'Dosa', key: 'dosa', match: /south|dosa|idli|medu/i },
  { label: 'Thali', key: 'thali', match: /thali|dabba|north indian|meal/i },
  { label: 'Chaat', key: 'chaat', match: /chaat|puri|bhel/i },
  { label: 'Rolls', key: 'frankie', match: /frankie|wrap|roll/i },
  { label: 'Samosa', key: 'samosa', match: /samosa/i },
  { label: 'Sandwich', key: 'sandwich', match: /sandwich|toast/i },
  { label: 'Chai', key: 'chai', match: /chai|tea\b|coffee/i },
];
export function foodKey(item: { name: string; imageUrl: string }) {
  const special = [
    'momos',
    'dabeli',
    'misal',
    'bhajiya',
    'medu',
    'panipuri',
  ].find((k) => item.name.toLowerCase().replaceAll(' ', '').includes(k));
  return (
    special ??
    foods.find((f) => f.match.test(item.name))?.key ??
    foods.find((f) => f.match.test(item.imageUrl))?.key ??
    'vada'
  );
}
export function FoodArtwork({
  type,
  name = '',
  className = 'w-full h-full',
  priority = false,
}: {
  type: string;
  name?: string;
  className?: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState('');
  const key = foodKey({ name, imageUrl: type });
  const external =
    /^(https?:\/\/|\/|data:image\/)/i.test(type) && type !== failed;
  const cutout = !external && !photos[key];
  const url = external
    ? type
    : '/food/' + (cutout ? key : 'photo-' + photos[key]) + '.webp';
  return (
    <img
      src={url}
      alt={name}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(type)}
      className={className + ' block ' + (cutout ? 'food-cut' : 'object-cover')}
    />
  );
}
