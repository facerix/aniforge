import { test } from "node:test";
import assert from "node:assert/strict";
import { UndoStack } from "../dist/src/UndoStack.js";

test("starts empty", () => {
  const stack = new UndoStack();
  assert.equal(stack.canUndo, false);
  assert.equal(stack.canRedo, false);
  assert.equal(stack.undo("now"), null);
  assert.equal(stack.redo("now"), null);
  // A refused undo must not record "now" as something to redo.
  assert.equal(stack.canUndo, false);
  assert.equal(stack.canRedo, false);
});

test("walks back and forward through every state", () => {
  const stack = new UndoStack();
  stack.push("a");
  stack.push("b");
  assert.equal(stack.undo("c"), "b");
  assert.equal(stack.undo("b"), "a");
  assert.equal(stack.canUndo, false);
  assert.equal(stack.redo("a"), "b");
  assert.equal(stack.redo("b"), "c");
  assert.equal(stack.canRedo, false);
  assert.equal(stack.undo("c"), "b");
});

test("a new edit discards redo", () => {
  const stack = new UndoStack();
  stack.push("a");
  stack.undo("b");
  stack.push("a");
  assert.equal(stack.canRedo, false);
  assert.equal(stack.undo("c"), "a");
});

test("drops the oldest entry past the limit", () => {
  const stack = new UndoStack(2);
  for (const state of ["a", "b", "c"]) stack.push(state);
  assert.equal(stack.undo("d"), "c");
  assert.equal(stack.undo("c"), "b");
  assert.equal(stack.undo("b"), null);
});

test("clear empties both directions", () => {
  const stack = new UndoStack();
  stack.push("a");
  stack.push("b");
  stack.undo("c");
  stack.clear();
  assert.equal(stack.canUndo, false);
  assert.equal(stack.canRedo, false);
});
