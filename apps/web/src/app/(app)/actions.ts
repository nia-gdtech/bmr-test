"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { LOCALE_COOKIE, locales } from "@/lib/i18n";

export async function setLanguage(nextLocale: string) {
  if (!(locales as readonly string[]).includes(nextLocale)) return;

  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE, nextLocale, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
  });

  const headerStore = await headers();
  const referer = headerStore.get("referer");
  if (referer) {
    try {
      const url = new URL(referer);
      redirect(`${url.pathname}${url.search}`);
    } catch {
      // ignore
    }
  }

  redirect("/dashboard");
}
