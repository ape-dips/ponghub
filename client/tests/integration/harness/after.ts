// Stands in for Next's after() (see setup.ts). Next runs an after() task once the
// response has been sent, inside a request it is serving; the harness calls route
// handlers directly, outside any such request, where the real after() throws.
// Here the tasks wait in a queue, and api.ts's request() settles them after the
// handler has returned its response, as Next does. So a test sees what a task
// did (the verification email, #353) once the request is done.
type AfterTask = Promise<unknown> | (() => unknown);

const pending: Promise<unknown>[] = [];

export function after(task: AfterTask): void {
  pending.push(typeof task === "function" ? Promise.resolve().then(task) : task);
}

/** Waits for every queued task, including tasks they queue. Failures are dropped, as Next logs them. */
export async function settleAfterTasks(): Promise<void> {
  while (pending.length) await Promise.allSettled(pending.splice(0));
}
