import Link from "next/link";
import type { PackageAvailability } from "@/lib/sale";
import type { T } from "@/lib/sanity";

/** Zamiast przycisku pakietu/Kontynuacji: brak poziomu albo za mało podcastów do wyboru na poziomie kursanta. */
export default function PackageUnavailable({ avail, t }: { avail: Exclude<PackageAvailability, { ok: true }>; t: T }) {
  if (avail.reason === "level") {
    return (
      <p className="notice">
        {t("package.noLevel")} <Link href="/konto#poziom">{t("package.setLevel")}</Link>
      </p>
    );
  }
  return (
    <p className="notice">
      {t("package.unavailable", { level: t(`level.${avail.level}`), need: avail.need, have: avail.have })}
    </p>
  );
}
