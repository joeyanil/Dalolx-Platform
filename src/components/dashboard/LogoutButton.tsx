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
      <button onClick={handleLogout} disabled={loading} aria-label="Sign out" className="text-text-tertiary hover:text-text-primary dark:hover:text-text-primary-dark">
        <LogOut className="h-4 w-4" />
      </button>
    );
  }

  return (
    <button
      onClick={handleLogout}
      disabled={loading}
      className="mt-2 flex w-full items-center gap-2 rounded-md px-3 py-2 text-body-sm font-medium text-text-secondary transition-colors hover:bg-background hover:text-text-primary disabled:opacity-50 dark:text-text-secondary-dark dark:hover:bg-surface-dark-raised dark:hover:text-text-primary-dark"
    >
      <LogOut className="h-4 w-4" aria-hidden="true" />
      Sign out
    </button>
  );
}
