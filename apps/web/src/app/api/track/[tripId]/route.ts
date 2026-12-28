import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ tripId: string }> }
) {
  const { tripId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(tripId)) {
    return NextResponse.json(
      { error: "Invalid trip tracking link." },
      { status: 400 }
    );
  }

  const apiBase = (
    process.env.INTERNAL_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    ""
  ).replace(/\/+$/, "");

  if (!apiBase) {
    return NextResponse.json(
      {
        tripId,
        unavailable: true,
        reason: "Live dispatch server is not connected to this web environment yet."
      },
      { status: 200 }
    );
  }

  try {
    const res = await fetch(`${apiBase}/v1/trips/${tripId}/share`, {
      cache: "no-store",
      headers: { Accept: "application/json" }
    });
    const body = await res.json().catch(() => ({}));
    return NextResponse.json(body, { status: res.status });
  } catch {
    return NextResponse.json(
      {
        tripId,
        unavailable: true,
        reason: "Unable to reach the live RYVV dispatch server right now."
      },
      { status: 200 }
    );
  }
}
