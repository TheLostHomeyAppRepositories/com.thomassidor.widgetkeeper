/** How long a request's id is remembered: a browser sends a request again within seconds, when its connection turns out dead. */
const KEPT_MS = 2 * 60e3;
const MAX_KEPT = 500;

/**
 * Requests that must never run twice (a tap that starts a Flow, or toggles; a copy), by the id the web dashboards page gave
 * each: browsers send a request again by themselves when the kept connection it went out on was closed before an
 * answer, POSTs too, and can't tell whether the app had it. The second one gets the first one's answer.
 */
export default class OnceCalls {

  private calls = new Map<string, { at: number, answer: Promise<unknown> }>();

  run<T>(id: unknown, fn: () => Promise<T>): Promise<T> {
    if (typeof id !== 'string' || !id || id.length > 64) return fn();
    const now = Date.now();
    // In the order they came, so the oldest are first.
    for (const [key, c] of this.calls) {
      if (now - c.at < KEPT_MS && this.calls.size < MAX_KEPT) break;
      this.calls.delete(key);
    }
    const had = this.calls.get(id);
    if (had) return had.answer as Promise<T>;
    const answer = fn();
    this.calls.set(id, { at: now, answer });
    return answer;
  }

}
