import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "@/lib/supabase/env";

const USER_PROTECTED_PREFIXES = [
  "/dashboard",
  "/leaderboard",
  "/chat",
  "/coach",
  "/profile",
  "/workout",
  "/programs",
  "/calendar",
  "/exercises",
  "/challenges",
  "/progress",
  "/achievements",
];

function isUserProtectedPath(pathname: string): boolean {
  return USER_PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function isAdminLoginPath(pathname: string): boolean {
  return pathname === "/admin/login" || pathname.startsWith("/admin/login/");
}

function isAdminProtectedPath(pathname: string): boolean {
  return (
    (pathname === "/admin" || pathname.startsWith("/admin/")) &&
    !isAdminLoginPath(pathname)
  );
}

function isAuthPublicBypassPath(pathname: string): boolean {
  return (
    pathname === "/auth/callback" ||
    pathname.startsWith("/auth/callback/") ||
    pathname === "/auth/reset-password" ||
    pathname.startsWith("/auth/reset-password/")
  );
}

function hasValidAdminRole(profile: {
  is_admin?: boolean | null;
  admin_role?: string | null;
  is_banned?: boolean | null;
} | null): boolean {
  if (!profile || profile.is_banned) return false;
  if (
    profile.admin_role === "super_admin" ||
    profile.admin_role === "moderator" ||
    profile.admin_role === "content_manager"
  ) {
    return true;
  }
  return profile.is_admin === true;
}

export async function updateSession(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const env = getSupabaseEnv();

  if (!env) {
    if (isAdminProtectedPath(pathname)) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/admin/login";
      redirectUrl.search = "";
      return NextResponse.redirect(redirectUrl);
    }
    if (isUserProtectedPath(pathname)) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/auth";
      redirectUrl.search = "";
      return NextResponse.redirect(redirectUrl);
    }
    return NextResponse.next({ request });
  }

  if (isAuthPublicBypassPath(pathname)) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  const isAuthenticated = Boolean(userId);

  if (isAdminProtectedPath(pathname)) {
    if (!userId) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/admin/login";
      redirectUrl.search = "";
      return NextResponse.redirect(redirectUrl);
    }

    const { data: adminProfile } = await supabase
      .from("profiles")
      .select("is_admin, admin_role, is_banned")
      .eq("id", userId)
      .maybeSingle();

    if (!hasValidAdminRole(adminProfile)) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/admin/login";
      redirectUrl.search = "";
      return NextResponse.redirect(redirectUrl);
    }
  }

  if (isAdminLoginPath(pathname) && userId) {
    const { data: adminProfile } = await supabase
      .from("profiles")
      .select("is_admin, admin_role, is_banned")
      .eq("id", userId)
      .maybeSingle();

    if (hasValidAdminRole(adminProfile)) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/admin";
      redirectUrl.search = "";
      return NextResponse.redirect(redirectUrl);
    }
  }

  if (!isAuthenticated && isUserProtectedPath(pathname)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/auth";
    redirectUrl.search = "";
    return NextResponse.redirect(redirectUrl);
  }

  if (isAuthenticated && pathname === "/") {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/dashboard";
    redirectUrl.search = "";
    return NextResponse.redirect(redirectUrl);
  }

  if (
    isAuthenticated &&
    pathname === "/auth" &&
    !searchParams.has("oauth") &&
    !searchParams.has("error")
  ) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/dashboard";
    redirectUrl.search = "";
    return NextResponse.redirect(redirectUrl);
  }

  return supabaseResponse;
}
