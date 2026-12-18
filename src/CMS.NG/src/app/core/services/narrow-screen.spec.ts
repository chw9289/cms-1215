import { TestBed } from '@angular/core/testing';
import { NARROW_SCREEN, NARROW_SCREEN_QUERY } from './narrow-screen';

describe('NARROW_SCREEN', () => {
  let listener: ((e: MediaQueryListEvent) => void) | undefined;
  let removed: boolean;

  function fakeQuery(matches: boolean): void {
    listener = undefined;
    removed = false;
    spyOn(window, 'matchMedia').and.callFake((query: string) => {
      expect(query).toBe(NARROW_SCREEN_QUERY);
      return {
        matches,
        addEventListener: (_: string, l: (e: MediaQueryListEvent) => void) => (listener = l),
        removeEventListener: () => (removed = true),
      } as unknown as MediaQueryList;
    });
  }

  it('starts from the current window width', () => {
    fakeQuery(true);
    expect(TestBed.inject(NARROW_SCREEN)()).toBeTrue();
  });

  it('follows the window as it crosses the breakpoint, and stops listening when the app is destroyed', () => {
    fakeQuery(false);
    const narrow = TestBed.inject(NARROW_SCREEN);
    expect(narrow()).toBeFalse();

    listener!({ matches: true } as MediaQueryListEvent);
    expect(narrow()).toBeTrue();

    TestBed.resetTestingModule();
    expect(removed).toBeTrue();
  });
});
