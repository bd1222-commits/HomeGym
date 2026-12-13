import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSupabaseEnv } from "@/lib/supabase/env";

function getSafeRedirectPath(nextParam: string | null): string {
  if (!nextParam) return "/dashboard";
  if (nextParam.startsWith("/") && !nextParam.startsWith("//")) {
    return nextParam;
  }
  return "/dashboard";
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const errorParam = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");
  const nextPath = getSafeRedirectPath(searchParams.get("next"));

  const env = getSupabaseEnv();
  if (!env) {
    return NextResponse.redirect(`${origin}/auth?error=config`);
  }

  if (errorParam) {
    const errUrl = new URL("/auth", origin);
    errUrl.searchParams.set("error", "oauth_failed");
    if (errorDescription) {
      errUrl.searchParams.set("error_description", errorDescription);
    }
    return NextResponse.redirect(errUrl);
  }

  if (code) {
    const forwardedHost = request.headers.get("x-forwarded-host");
    const isLocalEnv = process.env.NODE_ENV === "development";
    const redirectBase = isLocalEnv
      ? origin
      : forwardedHost
        ? `https://${forwardedHost}`
        : origin;

    const redirectResponse = NextResponse.redirect(`${redirectBase}${nextPath}`);
    const cookieStore = await cookies();

    const supabase = createServerClient(env.url, env.anonKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
            redirectResponse.cookies.set(name, value, options);
          });
        },
      },
    });

    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      return redirectResponse;
    }

    const errUrl = new URL("/auth", origin);
    errUrl.searchParams.set("error", "oauth_failed");
    if (error.message) {
      errUrl.searchParams.set("error_description", error.message);
    }
    return NextResponse.redirect(errUrl);
  }

  return NextResponse.redirect(`${origin}/auth?error=oauth_failed`);
}
