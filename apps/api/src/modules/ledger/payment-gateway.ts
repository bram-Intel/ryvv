import crypto from "node:crypto";
import type { AppEnv } from "../../config/env.js";

export interface InitializeCheckoutInput {
  reference: string;
  email: string;
  amountKobo: number;
  metadata?: Record<string, unknown>;
}

export interface InitializeCheckoutResult {
  provider: "PAYSTACK" | "FLUTTERWAVE";
  reference: string;
  authorizationUrl: string;
  mode: "live" | "dev-mock";
}

/**
 * Pluggable Payment Gateway boundary (Paystack active in Phase 1; Flutterwave add-on ready).
 */
export interface PaymentGateway {
  readonly provider: "PAYSTACK" | "FLUTTERWAVE";
  initializeCheckout(input: InitializeCheckoutInput): Promise<InitializeCheckoutResult>;
  verifyWebhookSignature(rawBody: string, signatureHeader: string | undefined): boolean;
}

export class PaystackGateway implements PaymentGateway {
  public readonly provider = "PAYSTACK" as const;

  constructor(private readonly env: AppEnv) {}

  async initializeCheckout(input: InitializeCheckoutInput): Promise<InitializeCheckoutResult> {
    const useLive = Boolean(this.env.PAYSTACK_SECRET_KEY) && this.env.NODE_ENV !== "test";

    if (!useLive) {
      return {
        provider: "PAYSTACK",
        reference: input.reference,
        authorizationUrl: `https://checkout.paystack.ryvv.local/${input.reference}`,
        mode: "dev-mock"
      };
    }

    const res = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.env.PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        reference: input.reference,
        email: input.email,
        amount: input.amountKobo,
        currency: "NGN",
        metadata: input.metadata
      })
    });

    if (!res.ok) {
      throw new Error(`Paystack initialize failed with HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      status: boolean;
      data?: { authorization_url: string };
    };
    if (!data.status || !data.data?.authorization_url) {
      throw new Error("Paystack returned invalid initialization payload.");
    }

    return {
      provider: "PAYSTACK",
      reference: input.reference,
      authorizationUrl: data.data.authorization_url,
      mode: "live"
    };
  }

  /** Constant-time HMAC-SHA512 verification matching Paystack's `x-paystack-signature` spec */
  verifyWebhookSignature(rawBody: string, signatureHeader: string | undefined): boolean {
    if (!signatureHeader) return false;
    const secret = this.env.PAYSTACK_SECRET_KEY || this.env.PAYSTACK_WEBHOOK_SECRET;
    const expected = crypto.createHmac("sha512", secret).update(rawBody).digest("hex");
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(signatureHeader.trim(), "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
}
