import type { OtpChannel, OtpPurpose } from "@ryvv/shared";
import type { AppEnv } from "../../config/env.js";

export interface OtpDispatchMessage {
  target: string;
  channel: OtpChannel;
  purpose: OtpPurpose;
  code: string;
  ttlMinutes: number;
}

export interface OtpDispatchResult {
  delivered: boolean;
  provider: string;
  channel: OtpChannel;
  /** Only populated in local dev/test bypass mode for deterministic testing */
  devCode?: string;
}

export interface OtpChannelProvider {
  readonly name: string;
  send(msg: OtpDispatchMessage): Promise<OtpDispatchResult>;
}

class TermiiSmsProvider implements OtpChannelProvider {
  public readonly name = "termii-sms";
  constructor(
    private readonly apiKey: string,
    private readonly senderId: string
  ) {}

  async send(msg: OtpDispatchMessage): Promise<OtpDispatchResult> {
    const res = await fetch("https://v3.api.termii.com/api/sms/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: this.apiKey,
        to: msg.target.replace(/^\+/, ""),
        from: this.senderId,
        sms: `Your RYVV verification code is ${msg.code}. Expires in ${msg.ttlMinutes} minutes. Do not share this code.`,
        type: "plain",
        channel: "dnd"
      })
    });
    if (!res.ok) {
      throw new Error(`Termii SMS failed with status ${res.status}`);
    }
    return { delivered: true, provider: this.name, channel: msg.channel };
  }
}

class TermiiWhatsAppProvider implements OtpChannelProvider {
  public readonly name = "termii-whatsapp";
  constructor(
    private readonly apiKey: string,
    private readonly senderId: string
  ) {}

  async send(msg: OtpDispatchMessage): Promise<OtpDispatchResult> {
    const res = await fetch("https://v3.api.termii.com/api/sms/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: this.apiKey,
        to: msg.target.replace(/^\+/, ""),
        from: this.senderId,
        sms: `RYVV verification code: *${msg.code}* (valid for ${msg.ttlMinutes} mins). Never share this code with anyone.`,
        type: "plain",
        channel: "whatsapp"
      })
    });
    if (!res.ok) {
      throw new Error(`Termii WhatsApp failed with status ${res.status}`);
    }
    return { delivered: true, provider: this.name, channel: msg.channel };
  }
}

class ResendEmailProvider implements OtpChannelProvider {
  public readonly name = "resend-email";
  constructor(
    private readonly apiKey: string,
    private readonly from: string
  ) {}

  async send(msg: OtpDispatchMessage): Promise<OtpDispatchResult> {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: this.from,
        to: [msg.target],
        subject: `Your RYVV verification code: ${msg.code}`,
        html: `
          <div style="font-family:Inter,system-ui,-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:28px 24px;color:#071430;background:#ffffff;border:1px solid #e2eaf6;border-radius:16px">
            <p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:0.08em;color:#0B4FD9;text-transform:uppercase">RYVV Security</p>
            <h2 style="margin:0 0 12px;font-size:22px;font-weight:800;color:#071430">Your verification code</h2>
            <p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#334155">Use this 6-digit code to sign in to RYVV. It expires in ${msg.ttlMinutes} minutes.</p>
            <div style="background:#eef4ff;border:1px solid #c5d5ee;border-radius:12px;padding:16px;text-align:center;font-family:monospace;font-size:30px;font-weight:800;letter-spacing:8px;color:#0B4FD9">${msg.code}</div>
            <p style="margin:18px 0 0;font-size:12px;color:#64748b">Never share this code with anyone, including RYVV support. Ride your visions velocity.</p>
          </div>
        `
      })
    });
    if (!res.ok) {
      throw new Error(`Resend Email failed with status ${res.status}`);
    }
    return { delivered: true, provider: this.name, channel: msg.channel };
  }
}

class DevBypassProvider implements OtpChannelProvider {
  public readonly name = "dev-bypass";
  async send(msg: OtpDispatchMessage): Promise<OtpDispatchResult> {
    return {
      delivered: true,
      provider: this.name,
      channel: msg.channel,
      devCode: msg.code
    };
  }
}

export class MultiChannelOtpDispatcher {
  private readonly providers: Record<OtpChannel, OtpChannelProvider>;

  constructor(env: AppEnv) {
    const devProvider = new DevBypassProvider();
    const useDev = env.OTP_DEV_BYPASS && env.NODE_ENV !== "production";

    this.providers = {
      WHATSAPP:
        !useDev && env.TERMII_API_KEY
          ? new TermiiWhatsAppProvider(env.TERMII_API_KEY, env.TERMII_SENDER_ID)
          : devProvider,
      SMS:
        !useDev && env.TERMII_API_KEY
          ? new TermiiSmsProvider(env.TERMII_API_KEY, env.TERMII_SENDER_ID)
          : devProvider,
      EMAIL:
        !useDev && env.RESEND_API_KEY
          ? new ResendEmailProvider(env.RESEND_API_KEY, env.EMAIL_FROM)
          : devProvider
    };
  }

  async dispatch(msg: OtpDispatchMessage): Promise<OtpDispatchResult> {
    const primary = this.providers[msg.channel];
    try {
      return await primary.send(msg);
    } catch (err) {
      // Automatic resilient fallback: if WhatsApp fails in production, fall back to Termii SMS
      if (msg.channel === "WHATSAPP") {
        return this.providers.SMS.send({ ...msg, channel: "SMS" });
      }
      throw err;
    }
  }
}
