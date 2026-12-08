import type { Metadata } from "next";
import Link from "next/link";
import { dataMode } from "@/lib/data";
import "./globals.css";

export const metadata: Metadata = {
  title: "GEO Dashboard",
  description: "How AI assistants talk about our clients, and what to fix.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  let email: string | null = null;
  if (dataMode() === "live") {
    const { currentUser } = await import("@/lib/supabase/server");
    email = (await currentUser())?.email ?? null;
  }
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <header className="no-print border-b border-grid bg-surface">
          <div className="mx-auto max-w-6xl px-6 py-3 flex items-center gap-6">
            <Link href="/" className="font-semibold text-lg">GEO Dashboard</Link>
            <nav className="flex gap-4 text-sm">
              <Link href="/" className="hover:underline">Clients</Link>
              <Link href="/costs" className="hover:underline">Running costs</Link>
              <Link href="/how-it-works" className="hover:underline">How it works</Link>
            </nav>
            {email && (
              <form action="/auth/signout" method="post" className="ml-auto flex items-center gap-3 text-sm">
                <span className="muted hidden sm:inline">{email}</span>
                <button className="rounded border border-grid px-3 py-1">Sign out</button>
              </form>
            )}
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl px-6 py-8 flex-1">{children}</main>
      </body>
    </html>
  );
}
