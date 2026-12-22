/**
 * Undo and redo states, newest last. Knows nothing about what a state is; the
 * caller must never change one after handing it over.
 */
export class UndoStack<T> {
  #limit;

  #past: T[] = [];

  #future: T[] = [];

  constructor(limit = 100) {
    this.#limit = limit;
  }

  get canUndo() {
    return this.#past.length > 0;
  }

  get canRedo() {
    return this.#future.length > 0;
  }

  /** Record the state from before an edit. Discards redo. */
  push(before: T) {
    this.#past.push(before);
    if (this.#past.length > this.#limit) this.#past.shift();
    this.#future = [];
  }

  /**
   */
  undo(current: T) {
    if (!this.canUndo) return null;
    this.#future.push(current);
    return this.#past.pop() ?? null;
  }

  /**
   */
  redo(current: T) {
    if (!this.canRedo) return null;
    this.#past.push(current);
    return this.#future.pop() ?? null;
  }

  clear() {
    this.#past = [];
    this.#future = [];
  }
}
