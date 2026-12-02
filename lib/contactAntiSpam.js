import Contact from "@/models/Contact";

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "guerrillamailblock.com",
  "tempmail.com",
  "temp-mail.org",
  "yopmail.com",
  "10minutemail.com",
  "10minutemail.net",
  "trashmail.com",
  "sharklasers.com",
  "getnada.com",
  "dispostable.com",
  "maildrop.cc",
  "fakeinbox.com",
  "throwawaymail.com",
  "mintemail.com",
  "emailondeck.com",
  "mohmal.com",
  "tempail.com",
  "burnermail.io",
]);

const SPAM_PHRASES = [
  "seo services",
  "backlinks",
  "guest post",
  "casino",
  "gambling",
  "crypto giveaway",
  "viagra",
  "cialis",
  "porn",
  "escort",
  "onlyfans",
  "whatsapp me for loan",
  "boost your website traffic",
  "first page of google",
];

/**
 * Extract client IP from Next.js Request headers.
 */
export function getClientIp(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return (
    request.headers.get("x-real-ip") ||
    request.headers.get("cf-connecting-ip") ||
    ""
  ).trim();
}

/**
 * Verify Google reCAPTCHA v2/v3 token against Google siteverify API.
 */
export async function verifyRecaptchaToken(token, remoteIp = "") {
  const secretKey = process.env.RECAPTCHA_SECRET_KEY;
  if (!secretKey) {
    // Secret key not configured yet — skip Google API call so setup stays non-breaking
    return { skipped: true, success: true };
  }

  if (!token || typeof token !== "string") {
    return { success: false, error: "Please complete the reCAPTCHA verification." };
  }

  const params = new URLSearchParams();
  params.append("secret", secretKey);
  params.append("response", token);
  if (remoteIp) {
    params.append("remoteip", remoteIp);
  }

  const res = await fetch("https://www.google.com/recaptcha/api/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });

  if (!res.ok) {
    return { success: false, error: "Unable to verify reCAPTCHA. Please try again." };
  }

  const data = await res.json();
  if (!data.success) {
    return {
      success: false,
      error: "reCAPTCHA verification failed or expired. Please try again.",
    };
  }

  return { success: true };
}

/**
 * Run anti-spam checks (honeypot, timing, disposable email, dummy phone, spam text, rate limit).
 */
export async function validateContactAntiSpam(body, clientIp) {
  const {
    honeypot = "",
    formStartedAt,
    businessEmail = "",
    phone = "",
    message = "",
    companyName = "",
    contactPersonName = "",
  } = body;

  // 1. Honeypot trap — real humans never fill hidden field
  if (typeof honeypot === "string" && honeypot.trim() !== "") {
    return { blocked: true, status: 400, error: "Invalid submission detected." };
  }

  // 2. Minimum form fill duration (bots submit instantly < 2.5s)
  if (formStartedAt) {
    const elapsed = Date.now() - Number(formStartedAt);
    if (!Number.isNaN(elapsed) && elapsed >= 0 && elapsed < 2500) {
      return {
        blocked: true,
        status: 429,
        error: "Submission was too fast. Please wait a moment and try again.",
      };
    }
  }

  // 3. Disposable email domain check
  const emailLower = businessEmail.trim().toLowerCase();
  const emailDomain = emailLower.split("@")[1] || "";
  if (DISPOSABLE_DOMAINS.has(emailDomain)) {
    return {
      blocked: true,
      status: 400,
      error: "Please use a valid business or personal email address (disposable emails are not accepted).",
    };
  }

  // 4. Phone sanity check (allow international formats, reject obvious dummy patterns)
  const digitsOnly = phone.replace(/\D/g, "");
  if (digitsOnly.length < 7 || digitsOnly.length > 16) {
    return {
      blocked: true,
      status: 400,
      error: "Please enter a valid phone / WhatsApp number.",
    };
  }
  if (/^(\d)\1{6,}$/.test(digitsOnly) || digitsOnly === "1234567890" || digitsOnly === "0123456789") {
    return {
      blocked: true,
      status: 400,
      error: "Please enter a genuine phone / WhatsApp number.",
    };
  }

  // 5. Spam content & excessive URL filter
  const combinedText = `${companyName} ${contactPersonName} ${message}`.toLowerCase();
  if (SPAM_PHRASES.some((phrase) => combinedText.includes(phrase))) {
    return {
      blocked: true,
      status: 400,
      error: "Your message was flagged as promotional spam. Please submit a genuine product inquiry.",
    };
  }
  const urlMatches = message.match(/https?:\/\/|www\./gi) || [];
  if (urlMatches.length >= 2) {
    return {
      blocked: true,
      status: 400,
      error: "Please avoid putting multiple links in your message.",
    };
  }

  // 6. Rate limiting & duplicate message check in MongoDB
  const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000);
  const rateOrConditions = [{ businessEmail: emailLower }];
  if (clientIp) {
    rateOrConditions.push({ ipAddress: clientIp });
  }

  const recentCount = await Contact.countDocuments({
    $or: rateOrConditions,
    createdAt: { $gte: fifteenMinsAgo },
  });

  if (recentCount >= 3) {
    return {
      blocked: true,
      status: 429,
      error: "Too many inquiries submitted recently. Please try again after 15 minutes.",
    };
  }

  // Block identical duplicate inquiry within 24 hours
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const duplicate = await Contact.findOne({
    businessEmail: emailLower,
    message: message.trim(),
    createdAt: { $gte: twentyFourHoursAgo },
  })
    .select("_id")
    .lean();

  if (duplicate) {
    return {
      blocked: true,
      status: 429,
      error: "You have already submitted this exact inquiry recently. Our team will respond shortly.",
    };
  }

  return { blocked: false };
}
