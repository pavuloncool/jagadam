import Link from "next/link";
import type { T } from "@/lib/sanity";

/** Zamiast płatności: konto bez poziomu („Zgłoś się do nas”) nic nie kupi, dopóki lektor nie ustali poziomu. */
export default function LevelRequired({ t }: { t: T }) {
  return (
    <p className="notice">
      {t("purchase.noLevel")} <Link href="/konto#poziom">{t("package.setLevel")}</Link>
    </p>
  );
}
