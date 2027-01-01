import { NextRequest, NextResponse } from "next/server";
import { getMessages, addMessage } from "@/lib/store";

export async function GET(req: NextRequest) {
  const channelId = req.nextUrl.searchParams.get("channelId");
  if (!channelId) {
    return NextResponse.json({ error: "channelId required" }, { status: 400 });
  }
  return NextResponse.json({ messages: getMessages(channelId) });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (
    !body ||
    typeof body.channelId !== "string" ||
    typeof body.text !== "string" ||
    !body.text.trim()
  ) {
    return NextResponse.json(
      { error: "channelId and text required" },
      { status: 400 },
    );
  }
  const msg = addMessage({
    channelId: body.channelId,
    authorId: "me",
    text: body.text.trim().slice(0, 2000),
    kind: body.kind === "action" ? "action" : undefined,
  });
  return NextResponse.json({ message: msg }, { status: 201 });
}
