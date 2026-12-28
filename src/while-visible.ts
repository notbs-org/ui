/** Calls `read` every `milliseconds` while the page is seen, and when it is seen again. */
export function whileVisible(
  milliseconds: number,
  read: (signal: AbortSignal) => Promise<void>,
) {
  const controller = new AbortController();
  let reading = false;
  const next = async () => {
    if (reading || document.visibilityState !== 'visible') return;
    reading = true;
    await read(controller.signal);
    reading = false;
  };
  const timer = setInterval(next, milliseconds);
  document.addEventListener('visibilitychange', next, {
    signal: controller.signal,
  });
  return {
    next,
    stop: () => {
      controller.abort();
      clearInterval(timer);
    },
  };
}
