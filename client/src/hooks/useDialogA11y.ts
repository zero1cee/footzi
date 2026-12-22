import { useEffect, useRef } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const dialogStack: symbol[] = [];
let savedBodyOverflow: string | null = null;

/**
 * Makes a drawer or modal usable without a mouse: focus moves into it when it opens, Tab stays
 * inside, Escape closes ONLY the topmost stacked dialog, the page behind stops scrolling until the
 * last dialog closes, and focus returns to whatever opened it.
 * Attach the returned ref to the dialog panel and give that element role="dialog" and aria-modal.
 */
export const useDialogA11y = <T extends HTMLElement = HTMLDivElement>(open: boolean, onClose: () => void) => {
  const ref = useRef<T>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const token = Symbol('dialog');
    dialogStack.push(token);
    const opener = document.activeElement as HTMLElement | null;
    const panel = ref.current;
    const focusable = () => (panel ? Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)) : []);

    (focusable()[0] ?? panel)?.focus();
    if (dialogStack.length === 1) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }

    const onKeyDown = (event: KeyboardEvent) => {
      // Only the topmost open dialog responds to Escape / Tab so nested dialogs never collide
      if (dialogStack[dialogStack.length - 1] !== token) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const items = focusable();
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !panel?.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !panel?.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const idx = dialogStack.lastIndexOf(token);
      if (idx !== -1) dialogStack.splice(idx, 1);
      if (dialogStack.length === 0) {
        document.body.style.overflow = savedBodyOverflow ?? '';
        savedBodyOverflow = null;
      }
      opener?.focus?.();
    };
  }, [open]);

  return ref;
};
