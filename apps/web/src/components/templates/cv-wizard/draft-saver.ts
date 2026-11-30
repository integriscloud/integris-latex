/**
 * Saves of the draft of a template wizard (CvWizard). A draft is written only once the user has
 * changed something: the content of a fresh start (first visit without a draft, or after
 * "Recommencer") is never saved. Saves are sent one at a time, in the order asked; "Recommencer"
 * waits for the save in flight, then deletes the draft, and drops every save asked until it is
 * done, so a deleted draft is never written back.
 */
export class DraftSaver {
  /** Content of the fresh start, or null once the user changed something (or resumed a draft). */
  private pristine: string | null;
  private queue: Promise<unknown> = Promise.resolve();
  /** Increased by each restart: a save queued before it is not sent. */
  private generation = 0;
  private restarting = 0;

  constructor(pristine: string | null) {
    this.pristine = pristine;
  }

  /** Sends `content` with `send`, unless nothing changed since the fresh start: null then. */
  save(content: string, send: () => Promise<boolean>): Promise<boolean | null> {
    if (this.restarting > 0) return Promise.resolve(null);
    if (this.pristine !== null) {
      if (content === this.pristine) return Promise.resolve(null);
      this.pristine = null;
    }
    const generation = this.generation;
    const run = this.queue.then(() => (generation === this.generation ? send() : null));
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Deletes the draft with `remove` after the save in flight; `pristine` is the new start. */
  async restart(pristine: string, remove: () => Promise<void>): Promise<void> {
    this.generation += 1;
    this.restarting += 1;
    this.pristine = pristine;
    const run = this.queue.then(remove);
    this.queue = run.catch(() => undefined);
    try {
      await run;
    } finally {
      this.restarting -= 1;
    }
  }
}
