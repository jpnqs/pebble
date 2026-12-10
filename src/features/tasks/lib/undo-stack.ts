/** A session-long stack of undoable actions (newest last). Pure; the client keeps one instance. */
export type UndoEntry = { id: string; label: string; undo: () => unknown };

export class UndoStack {
  private entries: UndoEntry[] = [];
  constructor(private readonly limit = 50) {}

  push(entry: UndoEntry) {
    this.entries.push(entry);
    if (this.entries.length > this.limit) this.entries.shift();
  }

  /** Removes and returns the newest entry. */
  pop(): UndoEntry | undefined {
    return this.entries.pop();
  }

  /** Removes a specific entry (e.g. undone from its toast); returns it if it was still there. */
  take(id: string): UndoEntry | undefined {
    const i = this.entries.findIndex((e) => e.id === id);
    return i === -1 ? undefined : this.entries.splice(i, 1)[0];
  }

  get size() {
    return this.entries.length;
  }
}
