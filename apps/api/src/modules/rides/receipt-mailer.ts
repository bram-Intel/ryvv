import { formatNgnFromKobo } from "@ryvv/shared";

export interface TripReceiptEmailInput {
  toEmail: string;
  riderName: string;
  tripId: string;
  pickupAddress: string;
  dropoffAddress: string;
  fareKobo: number;
  bookingFeeKobo: number;
  paymentMethod: string;
  completedAtIso: string;
}

/**
 * Sends a branded RYVV HTML trip receipt via Resend when a trip completes.
 * Silently no-ops if RESEND_API_KEY is not configured or in test mode.
 */
export async function sendTripReceiptEmail(input: TripReceiptEmailInput): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM ?? "RYVV Rides <no-reply@send.ryvv.net>";
  if (!apiKey || process.env.NODE_ENV === "test") return;

  const totalKobo = input.fareKobo + input.bookingFeeKobo;
  const completedDate = new Date(input.completedAtIso).toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short"
  });

  const html = `
    <div style="font-family:Inter,system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:28px 24px;color:#071430;background:#ffffff;border:1px solid #e2eaf6;border-radius:18px">
      <p style="margin:0 0 4px;font-size:11px;font-weight:800;letter-spacing:0.1em;color:#0B4FD9;text-transform:uppercase">RYVV Trip Receipt</p>
      <h2 style="margin:0 0 6px;font-size:24px;font-weight:800;color:#071430">Thanks for riding, ${input.riderName}</h2>
      <p style="margin:0 0 20px;font-size:13px;color:#64748b">${completedDate} · Ref #${input.tripId.slice(0, 8).toUpperCase()}</p>

      <div style="background:#f5f9ff;border:1px solid #dbe6fa;border-radius:14px;padding:16px;margin-bottom:18px">
        <div style="font-size:12px;color:#64748b;margin-bottom:4px">TOTAL PAID (${input.paymentMethod})</div>
        <div style="font-size:30px;font-weight:900;color:#0B4FD9">${formatNgnFromKobo(totalKobo)}</div>
        ${
          input.bookingFeeKobo > 0
            ? `<div style="font-size:12px;color:#475569;margin-top:6px">Ride fare ${formatNgnFromKobo(input.fareKobo)} + Digital booking fee ${formatNgnFromKobo(input.bookingFeeKobo)}</div>`
            : ""
        }
      </div>

      <div style="border-top:1px solid #e2eaf6;padding-top:14px;font-size:13px;line-height:1.6">
        <div><strong style="color:#071430">Pickup:</strong> ${input.pickupAddress}</div>
        <div><strong style="color:#071430">Dropoff:</strong> ${input.dropoffAddress}</div>
      </div>

      <p style="margin:22px 0 0;font-size:12px;color:#64748b">
        RYVV Technologies Limited · Lagos, Nigeria · Ride your visions velocity.
      </p>
    </div>
  `;

  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from,
      to: [input.toEmail],
      subject: `Your RYVV trip receipt — ${formatNgnFromKobo(totalKobo)}`,
      html
    })
  }).catch(() => undefined);
}
