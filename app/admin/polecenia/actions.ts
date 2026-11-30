"use server";

import { redirect } from "next/navigation";
import { assertAdmin } from "@/lib/admin";
import { holdCredit, releaseCredit } from "@/lib/referrals";

/** Wstrzymanie wydania kodu 100 zł za poleconego (podejrzenie polecenia samego siebie). */
export async function hold(refereeId: string) {
  await assertAdmin();
  await holdCredit(refereeId);
  redirect("/admin/polecenia?ok=admin.referrals.held");
}

/** Zwolnienie wstrzymania: o kodzie zdecyduje cron (po 30 dniach od rejestracji poleconego). */
export async function release(refereeId: string) {
  await assertAdmin();
  await releaseCredit(refereeId);
  redirect("/admin/polecenia?ok=admin.referrals.released");
}
