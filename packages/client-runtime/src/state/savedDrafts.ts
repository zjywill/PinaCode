/** Reports the outcome of each draft save. Warns on the first of a run of failures, not on each. */
export function createDraftSaveReporter(warn: () => void): (saved: boolean) => void {
  let failing = false;
  return (saved) => {
    if (!saved && !failing) warn();
    failing = !saved;
  };
}
