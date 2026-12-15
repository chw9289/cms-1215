import { EnvironmentProviders, Provider } from '@angular/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

/** Common providers for component specs (PrimeNG + router + root services). */
export function provideTestingDefaults(): (Provider | EnvironmentProviders)[] {
  return [provideNoopAnimations(), providePrimeNG(), provideRouter([]), MessageService, ConfirmationService];
}

/** Clicks the native <button> rendered inside a <p-button data-testid="..."> host. */
export function clickPButton(root: HTMLElement, testId: string, index = 0): void {
  const host = root.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)[index];
  if (!host) throw new Error(`No element with data-testid="${testId}"`);
  (host.querySelector('button') ?? host).click();
}
