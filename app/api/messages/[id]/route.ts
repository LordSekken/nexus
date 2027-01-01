import { NextRequest, NextResponse } from "next/server";
import { ApiError, deleteMessage, editMessage } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const text =
    typeof body?.text === "string" ? body.text.trim().slice(0, 2000) : "";
  if (!text) {
    return NextResponse.json({ error: "text required" }, { status: 400 });
  }
  try {
    return NextResponse.json({ message: editMessage(id, text, "me") });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    throw e;
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  try {
    deleteMessage(id, "me");
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    throw e;
  }
}
