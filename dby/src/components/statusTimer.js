// Only for status reads. Never reschedule an action that starts a paid job.
export function scheduleStatus(check, delay) {
  const start = Date.now();
  let timer;
  let done = false;
  function cancel() {
    done = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", arm);
  }
  function arm() {
    if (done) return;
    clearTimeout(timer);
    const interval = document.hidden ? Math.max(delay, 30000) : delay;
    timer = setTimeout(() => {
      if (done) return;
      cancel();
      check();
    }, Math.max(0, start + interval - Date.now()));
  }
  document.addEventListener("visibilitychange", arm);
  arm();
  return cancel;
}
