import { WalkInIntakeForm } from "@/components/applications/walk-in-intake-form";
import { ApplicationTable } from "@/components/applications/application-table";
import { SectionTitle } from "@/components/ui";
import { listApplications, listBarangays, listTodas } from "@/lib/data";

export type WalkInSearchParams = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value ?? undefined;
}

/**
 * Counter intake for applicants with no account. The form records the
 * application and its paper documents; the register below is the same
 * application list filtered to walk-ins, so nothing diverges from the main
 * pipeline.
 */
export async function WalkInsPage({ searchParams }: { searchParams: WalkInSearchParams }) {
  const page = Number(single(searchParams.page) ?? "1") || 1;

  const [todas, barangays, result] = await Promise.all([
    listTodas(),
    listBarangays(),
    listApplications({ walkIn: true, page }),
  ]);

  return (
    <div className="space-y-6">
      <SectionTitle
        title="Walk-in applicants"
        description="Record an application at the counter without creating an account. The applicant can be approved, issued a franchise and released like any other application."
      />

      <WalkInIntakeForm todas={todas} barangays={barangays} />

      <div>
        <h2 className="mb-3 text-[1.0625rem] font-semibold text-ink">
          Walk-in register
        </h2>
        <ApplicationTable
          result={result}
          basePath="/staff"
          pageHref={(nextPage) => `/staff/walk-ins?page=${nextPage}`}
          emptyTitle="No walk-in applications recorded yet"
        />
      </div>
    </div>
  );
}
