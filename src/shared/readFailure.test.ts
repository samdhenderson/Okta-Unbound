import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  failedRequestError,
  isRetryable,
  readFailureOf,
  readFailureOfStatus,
  type ReadFailure,
} from './readFailure';
import { NO_HTTP_STATUS, NotConnectedError, OktaRequestError } from './scheduler/requestResult';
import { OperationCancelledError } from './scheduler/cancellation';
import { PaginatedFetchError } from './utils/oktaPagination';
import { OktaResponseShapeError, parseOkta } from './schemas/okta';

describe('readFailureOfStatus', () => {
  it.each<[number, ReadFailure]>([
    [NO_HTTP_STATUS, { code: 'transport' }],
    [401, { code: 'session-expired' }],
    [403, { code: 'forbidden' }],
    [404, { code: 'not-found' }],
    [429, { code: 'rate-limited' }],
    [500, { code: 'server', status: 500 }],
    [503, { code: 'server', status: 503 }],
    [400, { code: 'refused', status: 400 }],
    [409, { code: 'refused', status: 409 }],
    [302, { code: 'unreported' }],
  ])('maps %i to its reason', (status, expected) => {
    expect(readFailureOfStatus(status)).toEqual(expected);
  });
});

describe('readFailureOf', () => {
  it('reads the status a settled failure carries', () => {
    expect(readFailureOf({ success: false, status: 429, error: 'x' })).toEqual({
      code: 'rate-limited',
    });
  });

  it('reads the status a thrown OktaRequestError carries, never its message', () => {
    // The message says "forbidden"; the status is the evidence.
    expect(readFailureOf(new OktaRequestError(503, 'forbidden'))).toEqual({
      code: 'server',
      status: 503,
    });
  });

  it('reads a paginated walk’s failing page status', () => {
    expect(readFailureOf(new PaginatedFetchError('x', 403))).toEqual({ code: 'forbidden' });
  });

  it('names no reason for a failure that reported no status', () => {
    expect(readFailureOf(new PaginatedFetchError('x'))).toEqual({ code: 'unreported' });
    expect(readFailureOf(new OktaRequestError(undefined))).toEqual({ code: 'unreported' });
    expect(readFailureOf(new Error('Okta session expired'))).toEqual({ code: 'unreported' });
    expect(readFailureOf('a string')).toEqual({ code: 'unreported' });
  });

  it('classifies a boundary validation failure as unreadable', () => {
    expect(() => parseOkta(z.object({ id: z.string() }), {}, 'GET /x')).toThrow(
      OktaResponseShapeError,
    );
    expect(readFailureOf(new OktaResponseShapeError('x'))).toEqual({ code: 'unreadable' });
    const zod = z.object({ id: z.string() }).safeParse({});
    expect(zod.success).toBe(false);
    if (!zod.success) expect(readFailureOf(zod.error)).toEqual({ code: 'unreadable' });
  });

  it('classifies a missing tab and a cancellation by type', () => {
    expect(readFailureOf(new NotConnectedError())).toEqual({ code: 'no-tab' });
    expect(readFailureOf(new OperationCancelledError())).toEqual({ code: 'cancelled' });
  });
});

describe('isRetryable', () => {
  it.each<[ReadFailure, boolean]>([
    [{ code: 'rate-limited' }, true],
    [{ code: 'transport' }, true],
    [{ code: 'server', status: 502 }, true],
    [{ code: 'cancelled' }, true],
    [{ code: 'unreported' }, true],
    [{ code: 'forbidden' }, false],
    [{ code: 'not-found' }, false],
    [{ code: 'refused', status: 400 }, false],
    [{ code: 'unreadable' }, false],
    [{ code: 'session-expired' }, false],
    [{ code: 'no-tab' }, false],
  ])('%o → %s', (failure, expected) => {
    expect(isRetryable(failure)).toBe(expected);
  });
});

describe('failedRequestError', () => {
  it('carries the result’s status onto the thrown error', () => {
    const error = failedRequestError({ status: 401, error: 'expired' }, 'Load failed');
    expect(readFailureOf(error)).toEqual({ code: 'session-expired' });
  });
});

describe('the error a failure throws carries no Okta text', () => {
  it('keeps the status and the app-authored context, never result.error', () => {
    const error = failedRequestError(
      {
        status: 403,
        error: 'errorSummary: You do not have permission to perform the requested action',
      },
      'Load group rules',
    );
    expect(error.message).toBe('Load group rules (status 403)');
    expect(error.message).not.toContain('errorSummary');
  });
});
