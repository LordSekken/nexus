import { getBootstrap } from "@/lib/store";
import AppShell from "@/components/AppShell";

export const dynamic = "force-dynamic";

export default function Page() {
  return <AppShell bootstrap={getBootstrap()} />;
}
