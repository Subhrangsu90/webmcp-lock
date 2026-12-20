import type { Difference } from './check';
import type { Mode } from './lockfile';
import { assign, chain, create, NativeURL, sendRequest, stringify, warn } from './primordials';

export type Reason = Difference | 'redefined-mid-session' | 'unguarded-tool';

export interface Violation {
  type: 'webmcp-lock-violation';
  tool: string;
  reason: Reason;
  /** Null when the script is unknown, as it always is for tools that bypassed the shim. */
  script: string | null;
  page: string;
  mode: Mode;
  time: string;
}

/** Enough to see what is going on, without letting a hostile page flood the report endpoint. */
const MAX_REPORTS = 100;

/** Reports violations to the console and, when there is a `reportUri`, as JSON to that URL. */
export function createReporter(reportUri: string | undefined): (violation: Violation) => void {
  // Resolved now, so a <base> element added later cannot redirect the reports.
  const url = reportUri === undefined ? undefined : NativeURL.parse(reportUri, location.href)?.href;
  let count = 0;
  return (violation) => {
    if (count++ >= MAX_REPORTS) return;
    warn(`[webmcp-lock] ${violation.reason}: "${violation.tool}"`, violation);
    if (!url) return;
    const body = stringify(bare(violation));
    const post = (keepalive: boolean) =>
      sendRequest(
        url,
        bare({
          method: 'POST',
          body,
          headers: bare({ 'content-type': 'application/json' }),
          keepalive,
        }),
      );
    // With keepalive a report can finish after the visitor leaves the page. Browsers limit the
    // total size of such requests, and a hostile script can use that up, so then send it without.
    chain(post(true), undefined, () => {
      // A report that cannot be delivered must not cause errors on the page.
      chain(post(false), undefined, () => undefined);
      return undefined;
    });
  };
}

/** A copy that ignores anything planted on Object.prototype, such as `signal` or `toJSON`. */
function bare<T extends object>(source: T): T {
  return assign(create(null), source);
}
