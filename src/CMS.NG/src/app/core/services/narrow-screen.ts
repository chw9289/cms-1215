import { DestroyRef, InjectionToken, Signal, inject, signal } from '@angular/core';

/** Below this width the sidebar becomes a drawer (matches the pages' own one-column breakpoint). */
export const NARROW_SCREEN_QUERY = '(max-width: 767px)';

/** Whether the window is phone-narrow, kept up to date as it resizes. Tests provide a plain signal. */
export const NARROW_SCREEN = new InjectionToken<Signal<boolean>>('NARROW_SCREEN', {
  providedIn: 'root',
  factory: () => {
    const query = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(NARROW_SCREEN_QUERY) : null;
    const narrow = signal(query?.matches ?? false);
    if (query) {
      const onChange = (e: MediaQueryListEvent) => narrow.set(e.matches);
      query.addEventListener('change', onChange);
      inject(DestroyRef).onDestroy(() => query.removeEventListener('change', onChange));
    }
    return narrow.asReadonly();
  },
});
