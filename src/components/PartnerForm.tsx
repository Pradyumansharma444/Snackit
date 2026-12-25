import { Choice } from './Choice';
import { useRef, useState, useEffect, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Store,
  MapPin,
  ClipboardCheck,
  Pencil,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { Location, Identity } from '../model';
import type { Point } from '../utils/directions';
import { post } from '../lib/api';
import { StallAddress } from './StallAddress';
import './partner.css';

const steps = [
  {
    label: 'Owner & stall',
    icon: Store,
    title: 'Tell us about your stall',
    note: 'Add your contact details and the food you serve.',
  },
  {
    label: 'Location & hours',
    icon: MapPin,
    title: 'Where can people find you?',
    note: 'Set the pin at the counter so customers can get directions and check in.',
  },
  {
    label: 'Review & submit',
    icon: ClipboardCheck,
    title: 'Review your registration',
    note: 'Check your details before sending them to the Snackit team.',
  },
];
export function PartnerForm({
  user,
  place,
  complete,
}: {
  user: User;
  place: Location;
  complete: (result: Identity) => void;
}) {
  const [step, go] = useState(0);
  const [locating, locate] = useState(false);
  const [pin, setPin] = useState<Point | null>(null);
  const [missing, warn] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [invalidFssai, invalid] = useState(false);
  const [summary, preview] = useState<Record<string, string>>({});
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [step]);
  useEffect(() => {
    const viewport = window.visualViewport;
    const dialog = body.current?.closest('dialog');
    if (!viewport || !dialog) return;
    // Some mobile browsers resize only the visual viewport for the keyboard.
    const adjust = () => {
      if (viewport.scale !== 1) return;
      dialog.style.height = viewport.height + 'px';
      dialog.style.top = viewport.offsetTop + 'px';
    };
    adjust();
    viewport.addEventListener('resize', adjust);
    viewport.addEventListener('scroll', adjust);
    return () => {
      viewport.removeEventListener('resize', adjust);
      viewport.removeEventListener('scroll', adjust);
      dialog.style.removeProperty('height');
      dialog.style.removeProperty('top');
    };
  }, []);
  function changeStep(next: number) {
    fail('');
    warn(false);
    go(next);
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || locating) return;
    const form = e.currentTarget;
    const groups = form.querySelectorAll('fieldset');
    for (let i = 0; i <= step; i++) {
      for (const field of groups[i].querySelectorAll('input,textarea,select')) {
        const input = field as HTMLInputElement;
        if (input.type === 'text' || input.tagName === 'TEXTAREA') {
          const min = Math.max(1, input.minLength);
          input.setCustomValidity(
            input.value.trim().length < min
              ? 'Enter at least ' +
                  min +
                  ' non-space character' +
                  (min === 1 ? '' : 's') +
                  '.'
              : ''
          );
        }
        if (!input.validity.valid) {
          if (i !== step) changeStep(i);
          if (input.name === 'fssaiNumber') invalid(true);
          requestAnimationFrame(() => input.reportValidity());
          return;
        }
      }
      if (i === 1 && !pin) {
        go(1);
        warn(true);
        body.current?.querySelector<HTMLElement>('.partner-location')?.focus();
        return;
      }
    }
    const values = Object.fromEntries(new FormData(form)) as Record<
      string,
      string
    >;
    if (step < 2) {
      preview(values);
      changeStep(step + 1);
      return;
    }
    if (!pin) return;
    const { name, age, phone, isPureVeg, ...details } = values;
    wait(true);
    fail('');
    try {
      complete(
        await post('auth/register', {
          role: 'vendor',
          name: name.trim(),
          age,
          phone: '+91' + phone,
          businessDetails: {
            ...details,
            latitude: pin.lat,
            longitude: pin.lng,
            isPureVeg: isPureVeg === 'veg',
            legalTermsAccepted: true,
            kycVerificationMethod: 'manual',
          },
        })
      );
    } catch (err) {
      fail((err as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <form
      className="partner-flow"
      noValidate
      onSubmit={submit}
      onInput={(e) => {
        (e.target as HTMLInputElement).setCustomValidity?.('');
        fail('');
      }}
    >
      <aside className="partner-rail">
        <div className="partner-intro">
          <span>SNACKIT PARTNERS</span>
          <h3>
            Put your stall
            <br />
            on the map.
          </h3>
          <img src="/food/vada.webp" alt="" />
        </div>
        <ol aria-label="Registration progress">
          {steps.map(({ label, icon: Icon }, i) => (
            <li
              key={label}
              aria-current={i === step ? 'step' : undefined}
              data-done={step > i}
            >
              <span>{step > i ? <Check size={19} /> : <Icon size={19} />}</span>
              <b>{label}</b>
            </li>
          ))}
        </ol>
      </aside>
      <div className="partner-main">
        <div className="partner-body" ref={body}>
          <div className="partner-heading" key={step}>
            <span>Step {step + 1} of 3</span>
            <h3 tabIndex={-1} ref={heading}>
              {steps[step].title}
            </h3>
            <p>{steps[step].note}</p>
          </div>
          <fieldset
            className="form"
            hidden={step !== 0}
            aria-label="Owner and stall"
          >
            <label>
              Owner’s full name
              <input
                name="name"
                autoComplete="name"
                required
                minLength={2}
                maxLength={100}
                defaultValue={user.displayName || ''}
              />
            </label>
            <div className="duo">
              <label>
                Age
                <input
                  name="age"
                  type="number"
                  min={18}
                  max={110}
                  inputMode="numeric"
                  required
                  placeholder="18+"
                />
              </label>
              <label>
                Mobile (+91)
                <input
                  type="tel"
                  name="phone"
                  required
                  pattern="[6-9][0-9]{9}"
                  autoComplete="tel-national"
                  readOnly={!!user.phoneNumber}
                  defaultValue={user.phoneNumber?.slice(-10)}
                  placeholder="10 digits"
                />
              </label>
            </div>
            <div className="duo">
              <label>
                Stall name
                <input
                  name="businessName"
                  minLength={3}
                  maxLength={130}
                  required
                  placeholder="Your stall name"
                />
              </label>
              <label>
                Stall type
                <Choice name="stallType">
                  <option>Food stall</option>
                  <option>Restaurant</option>
                  <option>Home kitchen</option>
                  <option>Café</option>
                </Choice>
              </label>
            </div>
            <div className="duo">
              <label>
                Category
                <input
                  name="category"
                  maxLength={80}
                  placeholder="Snacks"
                  required
                />
              </label>
              <label>
                Cuisine
                <input
                  name="cuisine"
                  maxLength={120}
                  placeholder="South Indian"
                  required
                />
              </label>
            </div>
            <label>
              About your food
              <textarea
                name="description"
                maxLength={400}
                required
                placeholder="What do regulars come back for?"
              />
            </label>
            <label>
              Food served
              <Choice name="isPureVeg" defaultValue="mixed">
                <option value="veg">Pure veg only</option>
                <option value="mixed">Serves non-veg / mixed</option>
              </Choice>
            </label>
          </fieldset>
          <fieldset
            className="form"
            hidden={step !== 1}
            aria-label="Location and hours"
          >
            <StallAddress
              onPending={locate}
              active={step === 1}
              place={place}
              pin={pin}
              update={(p) => {
                setPin(p);
                warn(false);
              }}
              missing={missing}
            />
            <div className="duo">
              <label>
                Opens
                <input
                  type="time"
                  name="openingTime"
                  defaultValue="08:00"
                  required
                />
              </label>
              <label>
                Closes
                <input
                  type="time"
                  name="closingTime"
                  defaultValue="22:00"
                  required
                />
              </label>
            </div>
          </fieldset>
          <fieldset
            className="form"
            hidden={step !== 2}
            aria-label="Review and submit"
          >
            <div className="partner-review">
              <button
                type="button"
                disabled={busy}
                onClick={() => changeStep(0)}
              >
                <b>{summary.businessName}</b>
                <Pencil size={17} />
                Edit
              </button>
              <p>
                {summary.stallType} · {summary.category} · {summary.cuisine}
                {summary.isPureVeg === 'veg'
                  ? ' · Pure veg'
                  : ' · Serves non-veg / mixed'}
              </p>
              <p>{summary.description}</p>
              <p>
                {summary.name} · {summary.age} years · +91 {summary.phone}
              </p>
            </div>
            <div className="partner-review">
              <button
                type="button"
                disabled={busy}
                onClick={() => changeStep(1)}
              >
                <b>Location & hours</b>
                <Pencil size={17} />
                Edit
              </button>
              <p>
                {summary.address}
                {!summary.address
                  ?.toLowerCase()
                  .includes(summary.locality?.toLowerCase()) &&
                  ', ' + summary.locality}
              </p>
              <p>
                {summary.openingTime} – {summary.closingTime} · Pin confirmed
              </p>
            </div>
            <label>
              FSSAI registration number
              <input
                required
                name="fssaiNumber"
                inputMode="numeric"
                pattern="[0-9]{14}"
                maxLength={14}
                placeholder="14 digits"
                aria-invalid={invalidFssai}
                aria-describedby="partner-fssai"
                onBlur={(e) => invalid(!e.currentTarget.validity.valid)}
                onChange={(e) => invalid(/\D/.test(e.currentTarget.value))}
              />
              <small
                id="partner-fssai"
                className={invalidFssai ? 'accent' : 'muted'}
              >
                Enter exactly 14 digits, without letters or spaces.
              </small>
            </label>
            <p className="muted">
              Submitting converts your account to a partner account. Your
              documents will be reviewed by the Snackit team.
            </p>
            <label className="tick">
              <input type="checkbox" required />
              <span>
                I agree to the{' '}
                <a
                  className="accent"
                  href="/terms"
                  target="_blank"
                  rel="noreferrer"
                >
                  partner terms
                </a>
                .
              </span>
            </label>
          </fieldset>
        </div>
        <div className="partner-actions">
          {error && <p role="alert">{error}</p>}
          {step > 0 && (
            <button
              type="button"
              className="outline"
              disabled={busy}
              onClick={() => changeStep(step - 1)}
            >
              <ArrowLeft size={18} />
              Back
            </button>
          )}
          <button type="submit" className="solid" disabled={busy || locating}>
            {busy
              ? 'Submitting…'
              : step === 2
                ? 'Submit for review'
                : step === 1
                  ? 'Review details'
                  : 'Continue'}
            <ArrowRight size={18} />
          </button>
        </div>
      </div>
    </form>
  );
}
