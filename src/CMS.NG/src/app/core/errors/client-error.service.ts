import { HttpBackend, HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '@env/environment';
import { AuthService } from '@core/services/auth.service';

export const CLIENT_ERRORS_URL = `${environment.apiUrl}/client-errors`;

/** POST /api/client-errors body (the API cuts longer values too). */
export interface ClientErrorReport {
  message: string;
  stack?: string;
  /** The route the user was on. */
  url: string;
}

export const MAX_MESSAGE_LENGTH = 2000;
export const MAX_STACK_LENGTH = 8000;
/** The same error is sent at most once in this window. */
export const DEDUPE_WINDOW_MS = 10_000;
/** At most this many reports per page load, so an error in a loop cannot flood the log. */
export const MAX_REPORTS_PER_PAGE = 20;

/**
 * Sends errors the app could not handle to the API, which writes them to its error log file.
 * Best effort: nothing is sent while signed out (the endpoint needs a token), and a failed send is dropped.
 */
@Injectable({ providedIn: 'root' })
export class ClientErrorService {
  // Straight to the backend, past the interceptors: a failed report must not toast, sign the user out,
  // or raise another error to report.
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly lastSent = new Map<string, number>();
  private sent = 0;

  report(error: unknown): void {
    const token = this.auth.token();
    if (!token) return;

    const report = toReport(unwrap(error), this.router.url);
    if (!report) return;

    const now = Date.now();
    const last = this.lastSent.get(report.message);
    if (last !== undefined && now - last < DEDUPE_WINDOW_MS) return;
    if (this.sent >= MAX_REPORTS_PER_PAGE) return;
    this.lastSent.set(report.message, now);
    this.sent++;

    this.http
      .post(CLIENT_ERRORS_URL, report, { headers: { Authorization: `Bearer ${token}` } })
      .subscribe({ error: () => undefined });
  }
}

/** Zone.js wraps a rejected promise as { rejection }: report what was rejected. */
function unwrap(error: unknown): unknown {
  if (error && typeof error === 'object' && 'rejection' in error) return (error as { rejection: unknown }).rejection;
  return error;
}

/** null for errors not worth reporting: failed API calls (the API logs its own 500s; the rest are toasted). */
export function toReport(error: unknown, url: string): ClientErrorReport | null {
  if (error instanceof HttpErrorResponse) return null;
  if (error instanceof Error) {
    const message = error.message ? `${error.name}: ${error.message}` : error.name;
    return { message: cut(message, MAX_MESSAGE_LENGTH), stack: error.stack && cut(error.stack, MAX_STACK_LENGTH), url };
  }
  return { message: cut(describe(error), MAX_MESSAGE_LENGTH), url };
}

function describe(value: unknown): string {
  if (typeof value === 'string') return value || '(empty error)';
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function cut(value: string, max: number): string {
  return value.length <= max ? value : value.slice(0, max);
}
