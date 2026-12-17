import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { appConfig } from '../../app.config';
import { ClientErrorService } from './client-error.service';
import { GlobalErrorHandler } from './global-error-handler';

describe('GlobalErrorHandler', () => {
  let handler: GlobalErrorHandler;
  let reporter: jasmine.SpyObj<ClientErrorService>;
  let consoleError: jasmine.Spy;

  beforeEach(() => {
    reporter = jasmine.createSpyObj<ClientErrorService>('ClientErrorService', ['report']);
    consoleError = spyOn(console, 'error');
    TestBed.configureTestingModule({
      providers: [GlobalErrorHandler, { provide: ClientErrorService, useValue: reporter }],
    });
    handler = TestBed.inject(GlobalErrorHandler);
  });

  it('logs to the console and reports to the API', () => {
    const error = new Error('boom');
    handler.handleError(error);

    expect(consoleError).toHaveBeenCalledWith('ERROR', error);
    expect(reporter.report).toHaveBeenCalledOnceWith(error);
  });

  it('never throws, even when reporting does', () => {
    reporter.report.and.throwError('reporter broke');

    expect(() => handler.handleError(new Error('boom'))).not.toThrow();
    expect(consoleError).toHaveBeenCalledWith('Could not report the error to the API', jasmine.any(Error));
  });

  it('is the app\'s ErrorHandler', () => {
    expect(appConfig.providers).toContain(jasmine.objectContaining({ provide: ErrorHandler, useClass: GlobalErrorHandler }));
  });
});
