import { describe, expect, it } from 'vitest';
import { DraftSaver } from './draft-saver';

/** A fake server keeping the draft, whose PUT answers when `release` is called. */
function server() {
  const state = { draft: null as string | null, log: [] as string[] };
  const pending: (() => void)[] = [];
  return {
    state,
    put:
      (content: string, wait = false) =>
      () =>
        new Promise<boolean>((resolve) => {
          const done = () => {
            state.draft = content;
            state.log.push(`PUT ${content}`);
            resolve(true);
          };
          if (wait) pending.push(done);
          else done();
        }),
    remove: async () => {
      state.draft = null;
      state.log.push('DELETE');
    },
    release: () => pending.splice(0).forEach((done) => done()),
  };
}

describe('DraftSaver', () => {
  it('never saves the content of a fresh start', async () => {
    const fake = server();
    const saver = new DraftSaver('empty');
    expect(await saver.save('empty', fake.put('empty'))).toBeNull();
    expect(fake.state.draft).toBeNull();
    expect(await saver.save('typed', fake.put('typed'))).toBe(true);
    // Once the user changed something, every state is saved, the first one again included.
    expect(await saver.save('empty', fake.put('empty'))).toBe(true);
    expect(fake.state.log).toEqual(['PUT typed', 'PUT empty']);
  });

  it('saves a resumed draft as it changes', async () => {
    const fake = server();
    const saver = new DraftSaver(null);
    expect(await saver.save('resumed', fake.put('resumed'))).toBe(true);
    expect(fake.state.draft).toBe('resumed');
  });

  it('does not write the draft back after "Recommencer"', async () => {
    const fake = server();
    const saver = new DraftSaver(null);
    await saver.save('typed', fake.put('typed'));
    await saver.restart('empty', fake.remove);
    // The autosave of the reset form, and a step change without typing.
    expect(await saver.save('empty', fake.put('empty'))).toBeNull();
    expect(await saver.save('empty', fake.put('empty'))).toBeNull();
    expect(fake.state.draft).toBeNull();
    // Typing again starts a new draft.
    expect(await saver.save('new', fake.put('new'))).toBe(true);
    expect(fake.state.draft).toBe('new');
  });

  it('deletes after the save in flight and drops the saves asked meanwhile', async () => {
    const fake = server();
    const saver = new DraftSaver(null);
    const inFlight = saver.save('typed', fake.put('typed', true));
    // The PUT has left when "Recommencer" is clicked.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const queued = saver.save('more', fake.put('more', true));
    const restart = saver.restart('empty', fake.remove);
    // An autosave timer firing while the draft is being deleted, with the old content.
    expect(await saver.save('more', fake.put('more'))).toBeNull();
    fake.release();
    await restart;
    expect(await inFlight).toBe(true);
    expect(await queued).toBeNull();
    expect(fake.state.log).toEqual(['PUT typed', 'DELETE']);
    expect(fake.state.draft).toBeNull();
  });

  it('keeps going after a failed save', async () => {
    const fake = server();
    const saver = new DraftSaver(null);
    await expect(saver.save('a', () => Promise.reject(new Error('network')))).rejects.toThrow();
    expect(await saver.save('b', fake.put('b'))).toBe(true);
  });
});
