import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

export type FloatingPlacement =
  | 'bottom-start'
  | 'bottom-end'
  | 'bottom-center'
  | 'top-center'
  | 'top-start';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'summary',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getVisibleFocusables(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter((el) => {
    if (el.hasAttribute('disabled') || el.tabIndex === -1) return false;
    if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') {
      return false;
    }
    if (el.classList.contains('hidden')) return false;
    const hiddenAncestor = el.closest('[hidden], [aria-hidden="true"], .hidden');
    if (hiddenAncestor && container.contains(hiddenAncestor)) {
      return false;
    }
    const parentDetails = el.closest('details');
    if (parentDetails && !parentDetails.open && el.tagName !== 'SUMMARY') {
      return false;
    }
    return true;
  });
}

export interface FloatingPortalProps {
  isOpen: boolean;
  anchorRef?: React.RefObject<HTMLElement | null>;
  anchorPoint?: { x: number; y: number; width?: number; height?: number } | null;
  placement?: FloatingPlacement;
  offsetPx?: number;
  viewportPaddingPx?: number;
  onClose?: () => void;
  onEscape?: () => void;
  closeOnEscape?: boolean;
  returnFocusRef?: React.RefObject<HTMLElement | null>;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  autoFocusFirst?: boolean;
  trapFocus?: boolean;
  closeOnTabOut?: boolean;
  closeOnOutsidePointerDown?: boolean;
  role?: React.AriaRole;
  ariaLabel?: string;
  id?: string;
  dataTestId?: string;
  className?: string;
  style?: React.CSSProperties;
  onMouseDown?: React.MouseEventHandler<HTMLDivElement>;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
  children: React.ReactNode;
}

export function clampFloatingCoordinates(params: {
  anchorRect: { left: number; top: number; width: number; height: number };
  floatingWidth: number;
  floatingHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  placement: FloatingPlacement;
  offsetPx: number;
  paddingPx: number;
}): { left: number; top: number; maxWidth: number } {
  const {
    anchorRect,
    floatingWidth,
    floatingHeight,
    viewportWidth,
    viewportHeight,
    placement,
    offsetPx,
    paddingPx,
  } = params;

  const safeVw = Math.max(160, viewportWidth || 360);
  const safeVh = Math.max(160, viewportHeight || 640);
  const maxWidth = Math.max(120, safeVw - paddingPx * 2);
  const effectiveW = Math.min(floatingWidth || 240, maxWidth);
  const effectiveH = Math.min(floatingHeight || 120, safeVh - paddingPx * 2);

  let rawLeft = anchorRect.left;
  if (placement === 'bottom-end') {
    rawLeft = anchorRect.left + anchorRect.width - effectiveW;
  } else if (placement === 'bottom-center' || placement === 'top-center') {
    rawLeft = anchorRect.left + anchorRect.width / 2 - effectiveW / 2;
  }

  let rawTop =
    placement === 'top-center' || placement === 'top-start'
      ? anchorRect.top - effectiveH - offsetPx
      : anchorRect.top + anchorRect.height + offsetPx;

  // Flip vertically if top placement clips above viewport or bottom placement overflows below
  if (
    (placement === 'top-center' || placement === 'top-start') &&
    rawTop < paddingPx &&
    anchorRect.top + anchorRect.height + offsetPx + effectiveH <=
      safeVh - paddingPx
  ) {
    rawTop = anchorRect.top + anchorRect.height + offsetPx;
  } else if (
    placement.startsWith('bottom') &&
    rawTop + effectiveH > safeVh - paddingPx &&
    anchorRect.top - effectiveH - offsetPx >= paddingPx
  ) {
    rawTop = anchorRect.top - effectiveH - offsetPx;
  }

  const maxLeft = Math.max(paddingPx, safeVw - effectiveW - paddingPx);
  const maxTop = Math.max(paddingPx, safeVh - effectiveH - paddingPx);

  return {
    left: Math.round(Math.min(Math.max(paddingPx, rawLeft), maxLeft)),
    top: Math.round(Math.min(Math.max(paddingPx, rawTop), maxTop)),
    maxWidth: Math.round(maxWidth),
  };
}

export const FloatingPortal = forwardRef<HTMLDivElement, FloatingPortalProps>(
  function FloatingPortal(
    {
      isOpen,
      anchorRef,
      anchorPoint,
      placement = 'bottom-start',
      offsetPx = 6,
      viewportPaddingPx = 8,
      onClose,
      onEscape,
      closeOnEscape = true,
      returnFocusRef,
      initialFocusRef,
      autoFocusFirst = false,
      trapFocus = false,
      closeOnTabOut = false,
      closeOnOutsidePointerDown = false,
      role,
      ariaLabel,
      id,
      dataTestId,
      className = '',
      style,
      onMouseDown,
      onClick,
      children,
    },
    forwardedRef
  ) {
    const innerRef = useRef<HTMLDivElement | null>(null);
    useImperativeHandle(
      forwardedRef,
      () => innerRef.current as HTMLDivElement,
      []
    );

    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const onEscapeRef = useRef(onEscape);
    onEscapeRef.current = onEscape;
    const returnFocusHolderRef = useRef(returnFocusRef);
    returnFocusHolderRef.current = returnFocusRef;
    const initialFocusHolderRef = useRef(initialFocusRef);
    initialFocusHolderRef.current = initialFocusRef;
    const previousFocusRef = useRef<HTMLElement | null>(null);
    const recentOutsidePointerRef = useRef(false);

    const restoreFocus = useCallback(
      (allowPrevFallback = false) => {
        const focusTarget =
          returnFocusHolderRef.current?.current ??
          anchorRef?.current ??
          (allowPrevFallback ? previousFocusRef.current : null);
        if (
          focusTarget &&
          document.body.contains(focusTarget) &&
          typeof focusTarget.focus === 'function'
        ) {
          focusTarget.focus();
          if (document.activeElement !== focusTarget) {
            window.requestAnimationFrame(() => {
              if (document.body.contains(focusTarget)) {
                focusTarget.focus();
              }
            });
          }
        }
      },
      [anchorRef]
    );

    const [coords, setCoords] = useState<{
      left: number;
      top: number;
      maxWidth: number;
    }>({
      left: viewportPaddingPx,
      top: viewportPaddingPx,
      maxWidth:
        typeof window !== 'undefined'
          ? Math.max(120, window.innerWidth - viewportPaddingPx * 2)
          : 304,
    });

    const updatePosition = useCallback(() => {
      if (typeof window === 'undefined') return;
      const el = innerRef.current;
      const anchorEl = anchorRef?.current;

      let anchorRect: {
        left: number;
        top: number;
        width: number;
        height: number;
      };
      if (anchorPoint) {
        anchorRect = {
          left: anchorPoint.x,
          top: anchorPoint.y,
          width: anchorPoint.width ?? 0,
          height: anchorPoint.height ?? 0,
        };
      } else if (anchorEl) {
        const r = anchorEl.getBoundingClientRect();
        anchorRect = {
          left: r.left,
          top: r.top,
          width: r.width,
          height: r.height,
        };
      } else {
        anchorRect = {
          left: viewportPaddingPx,
          top: viewportPaddingPx,
          width: 0,
          height: 0,
        };
      }

      const floatingWidth = el?.offsetWidth || 240;
      const floatingHeight = el?.offsetHeight || 120;

      const next = clampFloatingCoordinates({
        anchorRect,
        floatingWidth,
        floatingHeight,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        placement,
        offsetPx,
        paddingPx: viewportPaddingPx,
      });

      setCoords((prev) =>
        prev.left === next.left &&
        prev.top === next.top &&
        prev.maxWidth === next.maxWidth
          ? prev
          : next
      );
    }, [anchorPoint, anchorRef, offsetPx, placement, viewportPaddingPx]);

    useLayoutEffect(() => {
      if (!isOpen) return;
      updatePosition();
    }, [isOpen, updatePosition, children]);

    useEffect(() => {
      if (!isOpen || typeof window === 'undefined') return;
      const onResizeOrScroll = () => updatePosition();
      window.addEventListener('resize', onResizeOrScroll);
      window.addEventListener('scroll', onResizeOrScroll, true);
      return () => {
        window.removeEventListener('resize', onResizeOrScroll);
        window.removeEventListener('scroll', onResizeOrScroll, true);
      };
    }, [isOpen, updatePosition]);

    useEffect(() => {
      if (!isOpen || typeof document === 'undefined') return;
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      if (!autoFocusFirst) return;

      const container = innerRef.current;
      if (!container) return;

      const preferred = initialFocusHolderRef.current?.current;
      if (preferred && container.contains(preferred)) {
        preferred.focus();
        return;
      }
      if (!container.contains(document.activeElement)) {
        const focusables = getVisibleFocusables(container);
        if (focusables.length > 0) {
          focusables[0].focus();
        } else {
          container.focus();
        }
      }
    }, [isOpen, autoFocusFirst]);

    useEffect(() => {
      if (!isOpen) return;
      const needsEscape = Boolean(
        closeOnEscape && (onEscapeRef.current || onCloseRef.current)
      );
      const needsTab = Boolean(
        trapFocus || (closeOnTabOut && onCloseRef.current)
      );
      if (!needsEscape && !needsTab) return;

      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && needsEscape) {
          if (document.body.hasAttribute('data-sideflow-modal-open')) {
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          (onEscapeRef.current ?? onCloseRef.current)?.();
          restoreFocus(autoFocusFirst);
          return;
        }

        if (e.key === 'Tab' && needsTab) {
          const container = innerRef.current;
          if (!container) return;
          const active = document.activeElement as HTMLElement | null;
          const focusInside = Boolean(active && container.contains(active));

          if (!focusInside && !(trapFocus && active === document.body)) {
            return;
          }

          const focusables = getVisibleFocusables(container);
          if (trapFocus) {
            if (focusables.length === 0) {
              e.preventDefault();
              container.focus();
              return;
            }
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (e.shiftKey) {
              if (
                !active ||
                !focusInside ||
                active === container ||
                active === first
              ) {
                e.preventDefault();
                last.focus();
              }
            } else {
              if (
                !active ||
                !focusInside ||
                active === container ||
                active === last
              ) {
                e.preventDefault();
                first.focus();
              }
            }
          } else if (closeOnTabOut && onCloseRef.current) {
            const isBoundary =
              focusables.length === 0 ||
              (e.shiftKey &&
                (active === container || active === focusables[0])) ||
              (!e.shiftKey && active === focusables[focusables.length - 1]);
            if (isBoundary) {
              e.preventDefault();
              onCloseRef.current?.();
              restoreFocus(true);
            }
          }
        }
      };

      window.addEventListener('keydown', onKeyDown, true);
      return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [
      isOpen,
      closeOnEscape,
      trapFocus,
      closeOnTabOut,
      autoFocusFirst,
      restoreFocus,
    ]);

    useEffect(() => {
      if (!isOpen || typeof window === 'undefined') return;
      const handleDismissPortals = () => {
        onCloseRef.current?.();
      };
      window.addEventListener('sideflow:dismiss-portals', handleDismissPortals);
      return () => {
        window.removeEventListener(
          'sideflow:dismiss-portals',
          handleDismissPortals
        );
      };
    }, [isOpen]);

    useEffect(() => {
      if (!isOpen || !closeOnOutsidePointerDown || !onCloseRef.current) return;
      let sawPointerDown = false;
      const handleOutside = (e: Event) => {
        if (e.type === 'pointerdown') {
          sawPointerDown = true;
        } else if (e.type === 'mousedown' && sawPointerDown) {
          sawPointerDown = false;
          return;
        }
        const container = innerRef.current;
        const target = e.target as Node | null;
        if (!container || !target) return;
        if (container.contains(target)) return;
        if (anchorRef?.current && anchorRef.current.contains(target)) return;
        recentOutsidePointerRef.current = true;
        window.setTimeout(() => {
          recentOutsidePointerRef.current = false;
        }, 50);
        onCloseRef.current?.();
      };
      window.addEventListener('pointerdown', handleOutside, true);
      window.addEventListener('mousedown', handleOutside, true);
      return () => {
        window.removeEventListener('pointerdown', handleOutside, true);
        window.removeEventListener('mousedown', handleOutside, true);
      };
    }, [isOpen, closeOnOutsidePointerDown, anchorRef]);

    const handleBlur: React.FocusEventHandler<HTMLDivElement> = (e) => {
      if (!closeOnTabOut || !onCloseRef.current) return;
      const related = e.relatedTarget as Node | null;
      if (related && e.currentTarget.contains(related)) return;
      onCloseRef.current?.();
      if (!related && !recentOutsidePointerRef.current) {
        restoreFocus(true);
      }
    };

    if (!isOpen || typeof document === 'undefined') return null;

    return createPortal(
      <div
        ref={innerRef}
        id={id}
        role={role}
        aria-label={ariaLabel}
        data-testid={dataTestId}
        data-sideflow-portal="true"
        tabIndex={autoFocusFirst || trapFocus ? -1 : undefined}
        onBlur={closeOnTabOut ? handleBlur : undefined}
        onMouseDown={onMouseDown}
        onClick={onClick}
        style={{
          position: 'fixed',
          left: `${coords.left}px`,
          top: `${coords.top}px`,
          maxWidth: `${coords.maxWidth}px`,
          zIndex: 90,
          ...style,
        }}
        className={className}
      >
        {children}
      </div>,
      document.body
    );
  }
);
