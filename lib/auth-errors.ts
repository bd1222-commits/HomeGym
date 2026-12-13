export function translateAuthError(message?: string | null): string {
  if (!message) {
    return "حدث خطأ غير متوقع أثناء المصادقة. يرجى المحاولة مرة أخرى.";
  }

  const normalized = message.toLowerCase();

  if (normalized.includes("invalid login credentials")) {
    return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
  }
  if (normalized.includes("email not confirmed")) {
    return "يرجى تأكيد بريدك الإلكتروني أولاً عبر الرابط المرسل إلى بريدك.";
  }
  if (
    normalized.includes("user already registered") ||
    normalized.includes("already been registered")
  ) {
    return "هذا البريد الإلكتروني مسجل بالفعل. جرّب تسجيل الدخول.";
  }
  if (
    normalized.includes("password should be at least") ||
    normalized.includes("weak password")
  ) {
    return "يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.";
  }
  if (
    normalized.includes("new password should be different") ||
    normalized.includes("same password")
  ) {
    return "يجب أن تكون كلمة المرور الجديدة مختلفة عن كلمة المرور السابقة.";
  }
  if (
    normalized.includes("unable to validate email address") ||
    normalized.includes("invalid email")
  ) {
    return "يرجى إدخال بريد إلكتروني صحيح.";
  }
  if (
    normalized.includes("rate limit") ||
    normalized.includes("too many requests") ||
    normalized.includes("for security purposes")
  ) {
    return "تم إرسال محاولات كثيرة. يرجى الانتظار دقيقة ثم المحاولة مرة أخرى.";
  }
  if (
    normalized.includes("provider is not enabled") ||
    normalized.includes("unsupported provider")
  ) {
    return "تسجيل الدخول عبر Google غير مفعّل حالياً في إعدادات Supabase. يمكنك تفعيله من Authentication ← Providers ← Google، أو المتابعة بالبريد الإلكتروني وكلمة المرور.";
  }
  if (normalized.includes("access_denied")) {
    return "تم إلغاء عملية تسجيل الدخول عبر Google.";
  }
  if (
    normalized.includes("expired") ||
    normalized.includes("otp_expired") ||
    normalized.includes("flow state")
  ) {
    return "انتهت صلاحية الرابط أو رمز الجلسة. يرجى طلب رابط جديد والمحاولة مجدداً.";
  }
  if (
    normalized.includes("network") ||
    normalized.includes("failed to fetch")
  ) {
    return "تعذّر الاتصال بالخادم. تحقق من اتصال الإنترنت وحاول مرة أخرى.";
  }

  return "تعذّر إتمام العملية. تأكد من بياناتك وحاول مرة أخرى.";
}
