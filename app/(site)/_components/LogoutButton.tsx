"use client";

export default function LogoutButton({ label }: { label: string }) {
  async function logout() {
    await fetch("/api/auth/sign-out", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    window.location.href = "/";
  }
  return (
    <button type="button" className="link" onClick={logout}>
      {label}
    </button>
  );
}
