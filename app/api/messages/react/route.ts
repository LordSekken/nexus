import { NextRequest, NextResponse } from "next/server";
import { toggleReaction } from "@/lib/store";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (
    !body ||
    typeof body.id !== "string" ||
    typeof body.emoji !== "string" ||
    !body.emoji
  ) {
    return NextResponse.json(
      { error: "id and emoji required" },
      { status: 400 },
    );
  }
  const msg = toggleReaction(body.id, body.emoji.slice(0, 8));
  if (!msg) {
    return NextResponse.json({ error: "message not found" }, { status: 404 });
  }
  return NextResponse.json({ message: msg });
}
