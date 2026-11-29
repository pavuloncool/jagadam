"use client";

import dynamic from "next/dynamic";

// Studio renderujemy tylko w przeglądarce: jego zależności nie działają w SSR na workerd.
const StudioClient = dynamic(() => import("./StudioClient"), { ssr: false });

export default function Studio() {
  return <StudioClient />;
}
