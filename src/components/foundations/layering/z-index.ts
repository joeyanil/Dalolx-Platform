/**
 * Centralized layering hierarchy (motion addendum §54) — nothing outside
 * this file should use an arbitrary z-[9999] value.
 */
export const Z_INDEX = {
  base: 0,
  stickyNav: 10,
  dropdown: 20,
  drawer: 30,
  modalBackdrop: 40,
  modal: 41,
  toast: 50,
  criticalOverlay: 60,
} as const;
