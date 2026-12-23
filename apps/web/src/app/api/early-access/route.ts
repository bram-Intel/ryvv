import { NextResponse } from "next/server";

type RegistrationRole = "rider" | "driver" | "fleet";

interface EarlyAccessPayload {
  role: RegistrationRole;
  fullName: string;
  email: string;
  phone: string;
  city: "Lagos" | "Abuja (Waitlist)";
  area?: string;
  vehicleInfo?: string;
  fleetSize?: string;
  companyName?: string;
}

const VALID_ROLES = new Set<RegistrationRole>(["rider", "driver", "fleet"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function POST(request: Request) {
  let body: Partial<EarlyAccessPayload>;
  try {
    body = (await request.json()) as Partial<EarlyAccessPayload>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const role = body.role;
  const fullName = (body.fullName ?? "").trim();
  const email = (body.email ?? "").trim().toLowerCase();
  const phone = (body.phone ?? "").trim();
  const city = body.city === "Abuja (Waitlist)" ? "Abuja (Waitlist)" : "Lagos";

  if (!role || !VALID_ROLES.has(role)) {
    return NextResponse.json({ error: "Select a valid registration type." }, { status: 400 });
  }
  if (fullName.length < 2 || fullName.length > 120) {
    return NextResponse.json({ error: "Please enter your full name." }, { status: 400 });
  }
  if (!EMAIL_RE.test(email) || email.length > 160) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }
  if (phone.length < 7 || phone.length > 25) {
    return NextResponse.json({ error: "Please enter a valid phone number." }, { status: 400 });
  }

  const area = (body.area ?? "").trim().slice(0, 120);
  const vehicleInfo = (body.vehicleInfo ?? "").trim().slice(0, 140);
  const fleetSize = (body.fleetSize ?? "").trim().slice(0, 40);
  const companyName = (body.companyName ?? "").trim().slice(0, 120);

  if (role === "driver" && vehicleInfo.length < 3) {
    return NextResponse.json(
      { error: "Please include your vehicle year, make, and model." },
      { status: 400 }
    );
  }
  if (role === "fleet" && (!companyName || !fleetSize)) {
    return NextResponse.json(
      { error: "Please provide your fleet or company name and number of vehicles." },
      { status: 400 }
    );
  }

  const referenceId = `RYVV-${role.slice(0, 3).toUpperCase()}-${Date.now().toString(36).toUpperCase().slice(-6)}`;

  const resendApiKey = process.env.RESEND_API_KEY;
  if (resendApiKey) {
    const fromEmail = process.env.RESEND_FROM_EMAIL ?? "RYVV <no-reply@send.ryvv.net>";
    const notifyTo = process.env.EARLY_ACCESS_NOTIFY_EMAIL ?? "admin@ryvv.net";
    const roleLabel =
      role === "driver" ? "Driver Partner" : role === "fleet" ? "Fleet Partner" : "Passenger";

    const detailsRows = [
      `<tr><td style="padding:6px 0;color:#64748B;">Reference</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(referenceId)}</td></tr>`,
      `<tr><td style="padding:6px 0;color:#64748B;">Category</td><td style="padding:6px 0;font-weight:700;">${escapeHtml(roleLabel)}</td></tr>`,
      `<tr><td style="padding:6px 0;color:#64748B;">Full Name</td><td style="padding:6px 0;">${escapeHtml(fullName)}</td></tr>`,
      `<tr><td style="padding:6px 0;color:#64748B;">Email</td><td style="padding:6px 0;">${escapeHtml(email)}</td></tr>`,
      `<tr><td style="padding:6px 0;color:#64748B;">Phone</td><td style="padding:6px 0;">${escapeHtml(phone)}</td></tr>`,
      `<tr><td style="padding:6px 0;color:#64748B;">Market</td><td style="padding:6px 0;">${escapeHtml(city)}</td></tr>`,
      area
        ? `<tr><td style="padding:6px 0;color:#64748B;">Area / Corridor</td><td style="padding:6px 0;">${escapeHtml(area)}</td></tr>`
        : "",
      vehicleInfo
        ? `<tr><td style="padding:6px 0;color:#64748B;">Vehicle</td><td style="padding:6px 0;">${escapeHtml(vehicleInfo)}</td></tr>`
        : "",
      companyName
        ? `<tr><td style="padding:6px 0;color:#64748B;">Fleet / Company</td><td style="padding:6px 0;">${escapeHtml(companyName)}</td></tr>`
        : "",
      fleetSize
        ? `<tr><td style="padding:6px 0;color:#64748B;">Fleet Size</td><td style="padding:6px 0;">${escapeHtml(fleetSize)}</td></tr>`
        : ""
    ]
      .filter(Boolean)
      .join("");

    try {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [notifyTo],
          reply_to: email,
          subject: `[RYVV Early Access] ${roleLabel}: ${fullName} (${city})`,
          html: `<div style="font-family:Inter,system-ui,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#071430;"><h2 style="margin:0 0 12px;color:#0B4FD9;">New RYVV ${escapeHtml(roleLabel)} Registration</h2><table style="width:100%;border-collapse:collapse;font-size:14px;">${detailsRows}</table><p style="margin-top:18px;font-size:12px;color:#64748B;">Submitted via ryvv.net/early-access · RYVV Technologies Limited</p></div>`
        })
      });
    } catch {
      // Non-blocking: registration still returns cleanly to the applicant.
    }
  }

  return NextResponse.json(
    {
      ok: true,
      referenceId,
      role,
      city
    },
    { status: 201 }
  );
}
