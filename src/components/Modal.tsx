import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  ariaLabel: string;
  role?: 'dialog' | 'alertdialog';
  id?: string;
  dataTestId?: string;
  maxWidthClass?: string;
  panelClassName?: string;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  onEscapeIntercept?: () => boolean;
  children: React.ReactNode;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'summary',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

let openModalCount = 0;

/**
 * Reference-counted guard that marks `document.body[data-sideflow-modal-open="true"]`
 * while a `<Modal>` or native OS file/directory picker dialog is active so unpinned
 * auto-hide blur listeners never retract the panel mid-dialog.
 */
export function acquireModalOpenGuard(): () => void {
  if (typeof document === 'undefined') return () => {};
  openModalCount += 1;
  document.body.setAttribute('data-sideflow-modal-open', 'true');
  let released = false;
  return () => {
    if (released) return;
    released = true;
    openModalCount = Math.max(0, openModalCount - 1);
    if (openModalCount === 0 && typeof document !== 'undefined') {
      document.body.removeAttribute('data-sideflow-modal-open');
    }
  };
}

function getVisibleFocusables(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => {
      if (el.hasAttribute('disabled') || el.tabIndex === -1) return false;
      if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') {
        return false;
      }
      if (el.classList.contains('hidden')) return false;
      const hiddenAncestor = el.closest('[hidden], [aria-hidden="true"], .hidden');
      if (hiddenAncestor && panel.contains(hiddenAncestor)) {
        return false;
      }
      const parentDetails = el.closest('details');
      if (parentDetails && !parentDetails.open && el.tagName !== 'SUMMARY') {
        return false;
      }
      return true;
    }
  );
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  ariaLabel,
  role = 'dialog',
  id,
  dataTestId,
  maxWidthClass = 'max-w-md',
  panelClassName = 'border-slate-700 space-y-4',
  initialFocusRef,
  onEscapeIntercept,
  children,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const initialFocusRefHolder = useRef(initialFocusRef);
  initialFocusRefHolder.current = initialFocusRef;
  const onEscapeInterceptRef = useRef(onEscapeIntercept);
  onEscapeInterceptRef.current = onEscapeIntercept;

  useEffect(() => {
    pointerDownOnBackdropRef.current = false;
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sideflow:dismiss-portals'));
    }
    const releaseModalGuard = acquireModalOpenGuard();

    // Ensure initial focus lands on initialFocusRef (if provided) or inside the modal
    const rafId = window.requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const preferred = initialFocusRefHolder.current?.current;
      if (preferred && panel.contains(preferred)) {
        preferred.focus();
        return;
      }
      if (!panel.contains(document.activeElement)) {
        const focusables = getVisibleFocusables(panel);
        if (focusables.length > 0) {
          focusables[0].focus();
        } else {
          panel.focus();
        }
      }
    });

    const handleKeyDownCapture = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (onEscapeInterceptRef.current?.()) {
          return;
        }
        onCloseRef.current();
        return;
      }

      if (e.key === 'Tab') {
        const panel = panelRef.current;
        if (!panel) return;
        const focusables = getVisibleFocusables(panel);

        if (focusables.length === 0) {
          e.preventDefault();
          panel.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || !panel.contains(active) || active === first) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (!active || !panel.contains(active) || active === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDownCapture, true);

    return () => {
      pointerDownOnBackdropRef.current = false;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDownCapture, true);
      releaseModalGuard();
      const prevEl = previousFocusRef.current;
      if (prevEl && document.body.contains(prevEl)) {
        try {
          prevEl.focus();
        } catch {
          // ignore
        }
      } else if (!document.body.hasAttribute('data-sideflow-modal-open')) {
        const fallbackEl =
          document.getElementById('sideflow-main') ??
          document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
        if (fallbackEl && document.body.contains(fallbackEl)) {
          try {
            fallbackEl.focus();
          } catch {
            // ignore
          }
        }
      }
    };
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      id={id}
      data-testid={dataTestId}
      role={role}
      aria-modal="true"
      aria-label={ariaLabel}
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onMouseDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (
          e.target === e.currentTarget &&
          pointerDownOnBackdropRef.current
        ) {
          pointerDownOnBackdropRef.current = false;
          onClose();
        } else {
          pointerDownOnBackdropRef.current = false;
        }
      }}
      className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[70] flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        onPointerUp={() => {
          pointerDownOnBackdropRef.current = false;
        }}
        onMouseUp={() => {
          pointerDownOnBackdropRef.current = false;
        }}
        onClick={(e) => e.stopPropagation()}
        className={`bg-slate-900 border rounded-2xl ${maxWidthClass} w-full max-h-[90vh] overflow-y-auto p-5 shadow-2xl focus:outline-none ${panelClassName}`}
      >
        {children}
      </div>
    </div>,
    document.body
  );
};
