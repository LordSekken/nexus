import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { createForumPost, getForumPosts } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/channels/<id>/posts?sort=activity|latest&tag=name  - forum posts. */
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const sort = req.nextUrl.searchParams.get("sort") ?? undefined;
    const tag = req.nextUrl.searchParams.get("tag") ?? undefined;
    return json({ posts: getForumPosts(id, { sort, tag }, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST { title, content, tags? } - create a forum post (thread + first message). */
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    const res = createForumPost(
      id,
      {
        title: typeof data.title === "string" ? data.title : "",
        content: typeof data.content === "string" ? data.content : "",
        tags: Array.isArray(data.tags) ? data.tags.map(String) : undefined,
      },
      actorId(req),
    );
    return json(res, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
