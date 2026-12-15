import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin/auth";

export async function POST() {
  const ctx = await getAdminContext();
  if (!ctx || (!ctx.permissions.cms && !ctx.permissions.workouts)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  revalidateTag("cms-settings", "max");
  revalidatePath("/");
  revalidatePath("/dashboard");
  revalidatePath("/programs");
  revalidatePath("/admin/training");
  revalidatePath("/workout/[id]", "page");
  return NextResponse.json({ ok: true });
}
