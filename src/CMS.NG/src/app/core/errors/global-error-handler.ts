import { ErrorHandler, Injectable, Injector, inject } from '@angular/core';
import { ClientErrorService } from './client-error.service';

/**
 * Replaces Angular's ErrorHandler: still logs to the browser console, and also sends the error to the API
 * error log (ClientErrorService). Catches errors from templates, lifecycle hooks, subscriptions without an
 * error callback, and (via provideBrowserGlobalErrorListeners) window errors and unhandled promise rejections.
 */
@Injectable()
export class GlobalErrorHandler extends ErrorHandler {
  // Resolved on first error, not at construction: ErrorHandler is created before the router and HttpClient exist.
  private readonly injector = inject(Injector);

  override handleError(error: unknown): void {
    super.handleError(error);
    try {
      this.injector.get(ClientErrorService).report(error);
    } catch (reportError) {
      // The error handler must never throw.
      console.error('Could not report the error to the API', reportError);
    }
  }
}
