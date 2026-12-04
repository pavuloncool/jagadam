"use server";

import { redirect } from "next/navigation";
import { assertAdmin } from "@/lib/admin";
import { decideClaim } from "@/lib/claims";

/** Decyzja w sprawie zgłoszenia: uznanie albo odrzucenie z uzasadnieniem (kursant dostaje e-mail). */
export async function decide(id: number, accept: boolean, form: FormData) {
  const admin = await assertAdmin();
  const note = String(form.get("note") ?? "").trim();
  if (!accept && !note) redirect(`/admin/zgloszenia?error=admin.claims.errNote#zgloszenie-${id}`);
  const ok = await decideClaim(id, accept, note || null, admin.user.id);
  redirect(ok ? `/admin/zgloszenia?ok=admin.claims.decided` : `/admin/zgloszenia?error=admin.claims.errState`);
}
