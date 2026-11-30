import { WalkInsPage } from "@/components/applications/walk-ins-page";
import { requireStaff } from "@/lib/auth-guard";

export const metadata = { title: "Walk-in applicants — MTOP Staff" };

export default async function StaffWalkInsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireStaff();
  return <WalkInsPage searchParams={await searchParams} />;
}
