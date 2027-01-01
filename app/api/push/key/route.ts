import { json } from "@/lib/http";
import { getVapidKeys } from "@/lib/push";

export const dynamic = "force-dynamic";

/** Public VAPID key the browser needs for pushManager.subscribe(). */
export async function GET() {
  return json({ publicKey: getVapidKeys().publicKey });
}
