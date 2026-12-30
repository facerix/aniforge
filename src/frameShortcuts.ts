/** Direction of an unhandled arrow key available for frame navigation. */
export function frameStepForKey(event: KeyboardEvent): -1 | 0 | 1 {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return 0;
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return 0;
  }

  // The event target at document level can be a shadow host.
  const isEditing = event
    .composedPath()
    .some(
      (element) =>
        element instanceof HTMLElement &&
        (element.isContentEditable ||
          element.matches("input, select, textarea, palette-picker")),
    );
  if (isEditing) return 0;

  return event.key === "ArrowLeft" ? -1 : 1;
}
