import handler from "vinext/server/fetch-handler";
import { exportD1ToR2 } from "@/lib/backup";
import { deleteInactiveAccounts } from "@/lib/retention";

/** Harmonogramy z `triggers.crons` w wrangler.jsonc. */
export const CRON_BACKUP = "0 3 * * 1"; // poniedziałek 03:00 UTC: eksport D1 → R2
export const CRON_RETENTION = "30 3 * * *"; // codziennie 03:30 UTC: usuwanie kont nieaktywnych 12 mies.

export default {
  ...handler,
  fetch: handler.fetch,
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    if (controller.cron === CRON_BACKUP) {
      ctx.waitUntil(exportD1ToR2(env).then((r) => console.log("[cron] backup", r)));
    } else if (controller.cron === CRON_RETENTION) {
      ctx.waitUntil(deleteInactiveAccounts(env).then((r) => console.log("[cron] retention", r)));
    } else {
      console.warn("[cron] nieznany harmonogram", controller.cron);
    }
  },
} satisfies ExportedHandler<Env>;
