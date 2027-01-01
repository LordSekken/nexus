import { NextRequest, NextResponse } from "next/server";
import { ApiError, createDm } from "@/lib/store";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.memberId !== "string") {
    return NextResponse.json({ error: "memberId required" }, { status: 400 });
  }
  try {
    return NextResponse.json({ channel: createDm(body.memberId) });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    throw e;
  }
}
