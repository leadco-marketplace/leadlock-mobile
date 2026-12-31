export type ThemeModeName = 'dark' | 'light' | 'inner-light';

/** Matches Cash App and card buttons; Google requires at least 40dp. */
export const GOOGLE_PAY_BUTTON_HEIGHT = 48;

/** Google brand guidelines: minimum clear space on every side of the button. */
export const GOOGLE_PAY_CLEAR_SPACE = 8;

/**
 * Unlock and top-up sheets sit on Colors.panel.
 * Dark mode panel is navy, so the light Google Pay button is required.
 * Light and inner-light panels are white, so the dark button is required.
 */
export function googlePayButtonTone(mode: ThemeModeName): 'black' | 'white' {
  return mode === 'dark' ? 'white' : 'black';
}
