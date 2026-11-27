"use client";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { useState } from "react";

export function LogoutButton({ icon }: { icon?: boolean }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    setLoading(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  if (icon) {
    return (
      <button onClick={handleLogout} disabled={loading} aria-label="Sign out" className="clay clay-press inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-dash-text-2 hover:text-dash-text disabled:opacity-50">
        <LogOut className="h-5 w-5" aria-hidden="true" />
      </button>
    );
  }

  return (
    <button
      onClick={handleLogout}
      disabled={loading}
      className="mt-2 flex w-full items-center gap-2 rounded-md px-3 py-2 text-body-sm font-medium text-dash-text-2 transition-colors hover:bg-dash-soft hover:text-dash-text disabled:opacity-50 "
    >
      <LogOut className="h-4 w-4" aria-hidden="true" />
      Sign out
    </button>
  );
}
