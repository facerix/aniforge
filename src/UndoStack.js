/**
 * Undo and redo states, newest last. Knows nothing about what a state is; the
 * caller must never change one after handing it over.
 * @template T
 */
export class UndoStack {
  #limit;
  /** @type {T[]} */
  #past = [];
  /** @type {T[]} */
  #future = [];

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
  push(before) {
    this.#past.push(before);
    if (this.#past.length > this.#limit) this.#past.shift();
    this.#future = [];
  }

  /**
   * @param {T} current
   * @returns {T | null} the state to restore, or null if there is none
   */
  undo(current) {
    if (!this.canUndo) return null;
    this.#future.push(current);
    return this.#past.pop();
  }

  /**
   * @param {T} current
   * @returns {T | null} the state to restore, or null if there is none
   */
  redo(current) {
    if (!this.canRedo) return null;
    this.#past.push(current);
    return this.#future.pop();
  }

  clear() {
    this.#past = [];
    this.#future = [];
  }
}
