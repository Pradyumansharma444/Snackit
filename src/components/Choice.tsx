import { useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import './choice.css';

// The original control owns form submission, constraints and controlled values.
export function Choice(props: ComponentProps<'select'>) {
  const native = useRef<HTMLSelectElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [label, setLabel] = useState('');
  const [options, setOptions] = useState<
    { label: string; disabled: boolean; selected: boolean }[]
  >([]);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  function sync() {
    const el = native.current!;
    setLabel(el.selectedOptions[0]?.label || 'Choose');
    setTitle(
      props['aria-label'] ||
        el.closest('label')?.firstChild?.textContent?.trim() ||
        'Choose an option'
    );
  }
  useLayoutEffect(() => {
    sync();
  });
  useLayoutEffect(() => {
    const form = native.current?.form;
    const reset = () =>
      requestAnimationFrame(() => {
        if (native.current) sync();
      });
    form?.addEventListener('reset', reset);
    return () => form?.removeEventListener('reset', reset);
  }, []);
  function show() {
    const el = native.current!;
    if (el.disabled) return;
    setOptions(
      Array.from(el.options, (o) => ({
        label: o.label,
        disabled: o.disabled,
        selected: o.selected,
      }))
    );
    setOpen(true);
  }
  useLayoutEffect(() => {
    if (!open) return;
    const d = dialog.current!;
    function place() {
      const box = trigger.current!.getBoundingClientRect();
      const mobile = innerWidth <= 620;
      const width = Math.min(innerWidth - 24, Math.max(240, box.width));
      const above =
        box.top > innerHeight - box.bottom && innerHeight - box.bottom < 270;
      d.style.width = mobile ? '100%' : width + 'px';
      d.style.left = mobile
        ? '0'
        : Math.max(12, Math.min(box.left, innerWidth - width - 12)) + 'px';
      d.style.top = mobile || above ? 'auto' : box.bottom + 6 + 'px';
      d.style.bottom = mobile
        ? '0'
        : above
          ? innerHeight - box.top + 6 + 'px'
          : 'auto';
      d.style.maxHeight = mobile
        ? '68dvh'
        : Math.min(
            360,
            Math.max(100, (above ? box.top : innerHeight - box.bottom) - 20)
          ) + 'px';
    }
    place();
    d.showModal();
    (
      d.querySelector<HTMLButtonElement>('[aria-selected=true]:enabled') ||
      d.querySelector<HTMLButtonElement>('button:enabled')
    )?.focus();
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('resize', place);
      d.close();
      trigger.current?.focus({ preventScroll: true });
    };
  }, [open]);
  function select(i: number) {
    const el = native.current!;
    el.selectedIndex = i;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    sync();
    setOpen(false);
  }
  return (
    <span className="sn-choice">
      <select
        {...props}
        ref={native}
        tabIndex={-1}
        aria-hidden="true"
        onInvalid={(e) => {
          e.preventDefault();
          if (
            !e.currentTarget.form ||
            e.currentTarget.form.querySelector(':invalid') === e.currentTarget
          ) {
            trigger.current?.focus();
            show();
          }
        }}
        onFocus={() => trigger.current?.focus()}
      />
      <button
        type="button"
        ref={trigger}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={title + ' · ' + label}
        disabled={props.disabled}
        onClick={show}
        onKeyDown={(e) => {
          if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
            e.preventDefault();
            show();
          }
        }}
      >
        <span>{label}</span>
        <ChevronDown size={17} />
      </button>
      {open && (
        <dialog
          ref={dialog}
          aria-label={title}
          className="sn-options"
          onCancel={() => setOpen(false)}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.target === e.currentTarget) setOpen(false);
          }}
          onKeyDown={(e) => {
            const buttons = Array.from(
              dialog.current!.querySelectorAll<HTMLButtonElement>(
                'button:enabled'
              )
            );
            const at = buttons.indexOf(
              document.activeElement as HTMLButtonElement
            );
            const next = (
              {
                ArrowUp: at - 1,
                ArrowDown: at + 1,
                Home: 0,
                End: buttons.length - 1,
              } as Record<string, number>
            )[e.key];
            if (next !== undefined) {
              e.preventDefault();
              buttons[(next + buttons.length) % buttons.length]?.focus();
            } else if (e.key.length === 1 && e.key !== ' ')
              buttons
                .find((b) =>
                  b.textContent?.toLowerCase().startsWith(e.key.toLowerCase())
                )
                ?.focus();
          }}
        >
          <span role="listbox" aria-label={title}>
            <b>{title}</b>
            {options.map((o, i) => (
              <button
                type="button"
                role="option"
                key={i}
                disabled={o.disabled}
                aria-selected={o.selected}
                onClick={() => select(i)}
              >
                {o.label}
                {o.selected && <Check size={18} />}
              </button>
            ))}
          </span>
        </dialog>
      )}
    </span>
  );
}
