import type { Actions } from '../model';
import './diet.css';
export function DietSwitch({ a }: { a: Actions }) {
  return (
    <div className="food-switch" role="group" aria-label="Food preference">
      {(
        [
          ['all', 'All food'],
          ['veg', 'Veg'],
          ['non_veg', 'Non-veg'],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          data-diet={value}
          aria-pressed={
            a.diet === value || (a.diet === 'pure_veg' && value === 'veg')
          }
          onClick={() => a.chooseDiet(value)}
        >
          {value !== 'all' && <i aria-hidden="true" />}
          {a.diet === 'pure_veg' && value === 'veg' ? 'Pure veg' : label}
        </button>
      ))}
    </div>
  );
}
