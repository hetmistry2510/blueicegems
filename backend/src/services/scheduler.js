// Periodic jobs: overdue reminders, approval nudges, statements.
export async function runScheduledJobs(log) {
  const { runScheduledAutomations } = await import("./automation.js");
  const { sendMonthlyStatements } = await import("./dunning.js");
  const { ensureFreshRates } = await import("./metal.js");
  await ensureFreshRates().catch(err => log?.warn?.({ err: err.message }, "metal rates"));
  await runScheduledAutomations().catch(err => log?.warn?.({ err: err.message }, "automations"));
  const day = new Date().getUTCDate();
  if (day === 1) {
    await sendMonthlyStatements().catch(err => log?.warn?.({ err: err.message }, "statements"));
  }
}

export function startSchedulers(log) {
  const run = () => runScheduledJobs(log);
  setTimeout(run, 20_000).unref?.();
  setInterval(run, 15 * 60 * 1000).unref?.();
}
