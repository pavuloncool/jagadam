import handler from "vinext/server/fetch-handler";
import { exportD1ToR2 } from "@/lib/backup";
import { deleteInactiveAccounts } from "@/lib/retention";
import { issueReferralCredits, purgeSignupIps } from "@/lib/referrals";
import { expireLessons } from "@/lib/validity";

/** Harmonogramy z `triggers.crons` w wrangler.jsonc. */
export const CRON_BACKUP = "0 3 * * 1"; // poniedziałek 03:00 UTC: eksport D1 → R2
export const CRON_RETENTION = "30 3 * * *"; // codziennie 03:30 UTC: konta nieaktywne 12 mies., wygasłe lekcje

export default {
  ...handler,
  fetch: handler.fetch,
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    if (controller.cron === CRON_BACKUP) {
      ctx.waitUntil(exportD1ToR2(env).then((r) => console.log("[cron] backup", r)));
    } else if (controller.cron === CRON_RETENTION) {
      ctx.waitUntil(deleteInactiveAccounts(env).then((r) => console.log("[cron] retention", r)));
      // Lekcje niewykorzystane i nieumówione do daty ważności przepadają (lib/validity.ts).
      ctx.waitUntil(expireLessons(env).then((r) => console.log("[cron] expired lessons", r)));
      // Polecenia: kody 100 zł po 30 dniach od rejestracji poleconego; IP z rejestracji po 60 dniach.
      ctx.waitUntil(issueReferralCredits().then((r) => console.log("[cron] referral credits", r)));
      ctx.waitUntil(purgeSignupIps().then((n) => console.log("[cron] signup ip purged", n)));
    } else {
      console.warn("[cron] nieznany harmonogram", controller.cron);
    }
  },
} satisfies ExportedHandler<Env>;
