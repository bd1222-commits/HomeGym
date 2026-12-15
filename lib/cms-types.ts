import type { WorkoutCoverOverrides } from "@/lib/training/covers";

export const LANDING_MEDIA_BUCKET = "landing-media";

export type LandingSectionId =
  | "hero"
  | "before_after"
  | "how_it_works"
  | "goals"
  | "features"
  | "workout_preview"
  | "faq"
  | "final_cta";

export interface LandingSectionConfig {
  id: LandingSectionId;
  label: string;
  visible: boolean;
}

export interface LandingTransformationCase {
  id: string;
  title: string;
  description: string;
  category: "fat_loss" | "muscle";
  image_url: string;
  storage_path: string | null;
  active: boolean;
  order_index: number;
}

export interface LandingPageConfig {
  sections: LandingSectionConfig[];
  hero: {
    badge: string;
    title: string;
    subtitle: string;
    primaryCtaText: string;
    secondaryCtaText: string;
    loginPromptText: string;
    logoImagePath: string;
  };
  beforeAfter: {
    title: string;
    subtitle: string;
    disclaimer: string;
    cases: LandingTransformationCase[];
  };
  howItWorks: {
    title: string;
    subtitle: string;
    steps: Array<{ title: string; description: string }>;
  };
  goals: {
    title: string;
    subtitle: string;
    muscleTitle: string;
    muscleBadge: string;
    muscleDesc: string;
    muscleBullets: string[];
    fatLossTitle: string;
    fatLossBadge: string;
    fatLossDesc: string;
    fatLossBullets: string[];
  };
  features: {
    title: string;
    subtitle: string;
    items: Array<{ title: string; description: string }>;
  };
  workoutPreview: {
    title: string;
    subtitle: string;
    screenTitle: string;
    videoLabel: string;
    restLabel: string;
    nextExerciseLabel: string;
    progressLabel: string;
  };
  faq: {
    title: string;
    subtitle: string;
  };
  finalCta: {
    title: string;
    subtitle: string;
    buttonText: string;
  };
}

export interface CmsContent {
  heroTitle: string;
  heroSubtitle: string;
  heroImageUrl: string;
  marketingCopy: {
    muscle_title: string;
    muscle_desc: string;
    fat_loss_title: string;
    fat_loss_desc: string;
  };
  welcomeMessage: string;
  announcementBanner: {
    enabled: boolean;
    text: string;
    cta_label: string;
    cta_href: string;
  };
  promoOffers: {
    enabled: boolean;
    badge: string;
    title: string;
    discount_text: string;
  };
  pricingDisplay: {
    monthly: { price: string; daily: string };
    quarterly: { price: string; daily: string; savings: string };
    yearly: { price: string; daily: string; savings: string };
  };
  faqItems: Array<{ q: string; a: string }>;
  termsContent: string;
  privacyContent: string;
  landingConfig: LandingPageConfig;
  workoutCovers?: WorkoutCoverOverrides;
}

export const DEFAULT_LANDING_CONFIG: LandingPageConfig = {
  sections: [
    { id: "hero", label: "القسم الرئيسي (Hero)", visible: true },
    { id: "before_after", label: "رحلة التحول (قبل وبعد)", visible: true },
    { id: "how_it_works", label: "كيف تعمل HomeGym؟", visible: true },
    { id: "goals", label: "أهداف التدريب", visible: true },
    { id: "features", label: "مميزات المنصة", visible: true },
    { id: "workout_preview", label: "معاينة تجربة التدريب", visible: true },
    { id: "faq", label: "الأسئلة الشائعة", visible: true },
    { id: "final_cta", label: "الدعوة النهائية للتسجيل", visible: true },
  ],
  hero: {
    badge: "منصة لياقة منزلية عربية متكاملة بدون معدات",
    title: "جيمك المنزلي المتكامل — ابْنِ عضلاتك أو اخسر وزنك من غرفتك",
    subtitle:
      "خطط تدريبية عملية لمدة 30 يوماً بوزن الجسم فقط، بمدد 20 أو 40 أو 60 دقيقة يومياً حسب مستواك، مع إحماء وتهدئة وحماية لمفاصلك.",
    primaryCtaText: "ابدأ الاختبار الآن",
    secondaryCtaText: "تسجيل الدخول",
    loginPromptText: "لديك حساب بالفعل؟",
    logoImagePath: "/images/homegym-logo.jpg",
  },
  beforeAfter: {
    title: "رحلة التحول والتطور البدني من المنزل",
    subtitle:
      "قوة الاستمرارية لمدة 15–45 دقيقة يومياً تصنع فارقاً واضحاً في القوام واللياقة عند الالتزام بخطة تناسب مستواك.",
    disclaimer:
      "ملاحظة توضيحية: هذه الصور نماذج توضيحية لأشخاص افتراضيين لعرض فكرة المقارنة بين قبل وبعد، وليست نتائج حقيقية لعملاء أو ضماناً لنتائج محددة.",
    cases: [
      {
        id: "case-fat-loss-woman",
        title: "نموذج مسار التخسيس وحرق الدهون",
        description:
          "مقارنة توضيحية بين نقطة البداية (يمين) وبعد الالتزام بنظام كارديو ومقاومة منزلي متدرج (يسار).",
        category: "fat_loss",
        image_url: "/images/landing/transform-woman-fat-loss.jpg",
        storage_path: null,
        active: true,
        order_index: 1,
      },
      {
        id: "case-fat-loss-man",
        title: "نموذج شد الجسم وخسارة الوزن",
        description:
          "مقارنة توضيحية بين الحالة الأولى (يمين) وتقليل الدهون وتحسن القوام عبر تمارين بوزن الجسم (يسار).",
        category: "fat_loss",
        image_url: "/images/landing/transform-man-fat-loss.jpg",
        storage_path: null,
        active: true,
        order_index: 2,
      },
      {
        id: "case-muscle-man",
        title: "نموذج مسار بناء العضلات والشد",
        description:
          "مقارنة توضيحية بين نقطة البداية (يمين) وتطور البنية العضلية عبر خطط القوة المتدرجة بوزن الجسم (يسار).",
        category: "muscle",
        image_url: "/images/landing/transform-man-muscle.jpg",
        storage_path: null,
        active: true,
        order_index: 3,
      },
    ],
  },
  howItWorks: {
    title: "كيف تعمل منصة HomeGym؟",
    subtitle: "ثلاث خطوات واضحة تنقلك من التردد إلى روتين تمرين يومي منظم",
    steps: [
      {
        title: "يجيب المستخدم عن الاختبار ويحدد هدفه",
        description:
          "اختبار سريع يحدد مسارك (بناء العضلات أو خسارة الوزن)، مستواك، وقتك المتاح، وأي قيود في الركبة أو الظهر أو المعصم.",
      },
      {
        title: "يحصل على خطة تدريب مناسبة له",
        description:
          "تُجهّز لك خطة 30 يوماً بوزن الجسم (20 دقيقة للمبتدئ، 40 للمتوسط، 60 للمتقدم) مع أيام استشفاء وبدائل متوافقة مع قيودك.",
      },
      {
        title: "يبدأ التمارين ويتابع تقدمه وإنجازاته",
        description:
          "شغّل الجلسة خطوة بخطوة من الإحماء وحتى التهدئة، واجمع نقاط XP وحافظ على سلسلتك اليومية وحقق الشارات.",
      },
    ],
  },
  goals: {
    title: "اختر هدفك التدريبي",
    subtitle: "مساران مصممان خصيصاً للتدريب المنزلي دون أجهزة أو أوزان",
    muscleTitle: "الجسم بالكامل",
    muscleBadge: "قوة وشد بوزن الجسم",
    muscleDesc:
      "برامج مقاومة منزلية مركزة لتقوية العضلات وتطوير التحكم الحركي عبر 3 مستويات.",
    muscleBullets: [
      "تمارين وزن الجسم بدون معدات",
      "خطط متدرجة: مبتدئ، متوسط، ومتقدم",
      "تدرج أسبوعي في الشدة والحجم التدريبي",
    ],
    fatLossTitle: "خسارة الوزن",
    fatLossBadge: "حرق ولياقة شاملة",
    fatLossDesc:
      "توليفة متوازنة من تمارين المقاومة والنشاط القلبي المتدرج لرفع اللياقة وحرق السعرات.",
    fatLossBullets: [
      "تمارين كارديو ومقاومة منزلية",
      "خيارات منخفضة التأثير وصامتة بدون قفز",
      "خطط متدرجة تحترم أيام الراحة والاستشفاء",
    ],
  },
  features: {
    title: "كل ما تحتاجه في مكان واحد",
    subtitle: "مزايا عملية مبنية داخل المنصة لتسهيل التزامك اليومي",
    items: [
      {
        title: "خطط تدريبية لمدة 30 يوماً",
        description: "برامج منظمة بموجات تقدم أسبوعية وأيام استشفاء واضحة.",
      },
      {
        title: "مدد تلقائية حسب مستواك (20، 40، 60 دقيقة)",
        description: "تضبط الخطة مدة الجلسة تلقائياً: 20 دقيقة للمبتدئ، 40 للمتوسط، و60 للمتقدم.",
      },
      {
        title: "تمارين منزلية بدون معدات",
        description: "حركات تعتمد على وزن الجسم فقط في مساحة غرفتك.",
      },
      {
        title: "الإحماء والتهدئة في كل جلسة",
        description: "إحماء منظم لمدة 5 دقائق وتهدئة وإطالة لمدة 3–5 دقائق.",
      },
      {
        title: "معاينة التمارين قبل البدء",
        description: "راجع قائمة الحركات والوقت المتوقع بالكامل قبل تشغيل المؤقت.",
      },
      {
        title: "مشاهدة التمرين القادم أثناء الراحة",
        description: "بطاقة واضحة أثناء فترة الراحة تستعد فيها للحركة والمجموعة التالية.",
      },
      {
        title: "متابعة التقدم والإنجازات",
        description: "تقويم تدريبي شهري وتحديات وإنجازات مفتوحة تلقائياً.",
      },
      {
        title: "نظام XP والشعلة اليومية",
        description: "اكسب نقاطاً عن كل جلسة مكتملة وحافظ على استمراريتك.",
      },
      {
        title: "تخصيص الخطة وفق القيود الحركية",
        description: "تبديل آلي للحركات المتعارضة مع الركبة أو الظهر أو المعصم أو القفز.",
      },
    ],
  },
  workoutPreview: {
    title: "معاينة تجربة التدريب داخل HomeGym",
    subtitle: "واجهة موجهة للجوال خطوة بخطوة: حركة واحدة واضحة في كل لحظة",
    screenTitle: "مشغل الجلسة التفاعلي — المرحلة 2: التمرين الأساسي",
    videoLabel: "فيديو صامت متكرر بإطار ثابت للجوال",
    restLabel: "عداد راحة 45 ث مع زر +15 ثانية للجلسة الحالية",
    nextExerciseLabel: "بطاقة «استعد للتمرين التالي» تظهر أثناء الراحة",
    progressLabel: "مؤشر تقدم الجلسة العام وحفظ الحالة تلقائياً",
  },
  faq: {
    title: "الأسئلة الشائعة",
    subtitle: "إجابات سريعة قبل أن تبدأ اختبار تخصيص خطتك",
  },
  finalCta: {
    title: "جاهز لبناء روتينك المنزلي في 60 ثانية؟",
    subtitle:
      "أجب عن أسئلة الاختبار السريع واحصل على خطتك المخصصة حسب هدفك ومستواك ووقتك.",
    buttonText: "ابدأ الاختبار الآن",
  },
};

export const DEFAULT_CMS_CONTENT: CmsContent = {
  heroTitle: DEFAULT_LANDING_CONFIG.hero.title,
  heroSubtitle: DEFAULT_LANDING_CONFIG.hero.subtitle,
  heroImageUrl: "",
  marketingCopy: {
    muscle_title: DEFAULT_LANDING_CONFIG.goals.muscleTitle,
    muscle_desc: DEFAULT_LANDING_CONFIG.goals.muscleDesc,
    fat_loss_title: DEFAULT_LANDING_CONFIG.goals.fatLossTitle,
    fat_loss_desc: DEFAULT_LANDING_CONFIG.goals.fatLossDesc,
  },
  welcomeMessage:
    "أهلاً بك في HomeGym! استمر يومياً لتحافظ على سلسلتك وتقدّم في التصنيف.",
  announcementBanner: {
    enabled: false,
    text: "",
    cta_label: "",
    cta_href: "/pricing",
  },
  promoOffers: {
    enabled: false,
    badge: "عرض محدود",
    title: "",
    discount_text: "",
  },
  pricingDisplay: {
    monthly: { price: "$7.99", daily: "$0.27 / يوم" },
    quarterly: { price: "$18.99", daily: "$0.21 / يوم", savings: "وفر 21%" },
    yearly: { price: "$49.99", daily: "$0.14 / يوم", savings: "وفر 48%" },
  },
  faqItems: [
    {
      q: "هل أحتاج معدات؟",
      a: "لا، جميع خطط HomeGym تعتمد على وزن الجسم فقط في المنزل دون الحاجة إلى أجهزة أو أوزان (مع الإشارة الواضحة إذا احتجت لمنشفة منزلية بسيطة في حركات محددة).",
    },
    {
      q: "كيف أختار خطتي؟",
      a: "عند الضغط على «ابدأ الاختبار الآن»، يجيب حسابك على 6 أسئلة سريعة حول هدفك، مستواك، وقتك المتاح، وقيودك الحركية ليتم ترشيح الخطة المناسبة تلقائياً.",
    },
    {
      q: "هل يمكنني تغيير مدة التدريب؟",
      a: "نعم، مدة الجلسة ترتبط تلقائياً بمستواك (20 دقيقة للمبتدئ، 40 دقيقة للمتوسط، و60 دقيقة للمتقدم) ويمكنك تعديل مستواك في أي وقت.",
    },
    {
      q: "هل يمكنني تعديل خطتي؟",
      a: "نعم، يمكنك التبديل بين مسار بناء العضلات وخسارة الوزن أو تحديث مستواك وقيودك الحركية من صفحة «حسابي» أو صفحة «البرامج».",
    },
    {
      q: "كيف أتابع تقدمي؟",
      a: "من خلال لوحة «تمرينك اليوم»، والتقويم التدريبي الشهري، ونظام نقاط XP والشعلة اليومية والشارات في ملفك الشخصي.",
    },
    {
      q: "هل التمارين مناسبة لمن لديهم قيود في الركبة أو الظهر أو المعصم؟",
      a: "يمكنك تحديد قيودك ليقوم النظام باختيار بدائل حركية متوافقة تلقائياً أو استبعاد الحركة غير المناسبة، مع التنبيه بأن المحتوى إرشادي ولا يغني عن استشارة مختص عند وجود إصابة.",
    },
  ],
  termsContent:
    "باستخدامك منصة HomeGym فإنك توافق على الالتزام بقواعد المجتمع والاستخدام الشخصي للحساب. المحتوى الرياضي إرشادي ولا يغني عن الاستشارة الطبية عند وجود إصابات.",
  privacyContent:
    "نحترم خصوصيتك في HomeGym: بيانات القياسات الصحية الخاصة بك تظل مرئية لك وحدك ولا تظهر في التصنيف أو المجتمع، وتُستخدم بيانات الخطة لتحسين تجربتك التدريبية فقط.",
  landingConfig: DEFAULT_LANDING_CONFIG,
  workoutCovers: {},
};
