"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { UserPlus } from "lucide-react";

import { Alert, Button, Card, CardHeader, Field } from "@/components/ui";
import { createWalkInApplicationAction } from "@/lib/actions/walk-ins";
import { DOCUMENT_LABELS, REQUIRED_DOCUMENTS } from "@/lib/constants";
import { isDemoMode } from "@/lib/env";
import type { Barangay, DocumentType, Toda } from "@/types/database";

interface Result {
  ok: boolean;
  message: string;
  applicationId?: string;
  applicationNumber?: string;
}

export function WalkInIntakeForm({
  todas,
  barangays,
}: {
  todas: Toda[];
  barangays: Barangay[];
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [, startTransition] = useTransition();
  const [applicationType, setApplicationType] = useState<"new" | "renewal">("new");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const data = new FormData(formEl);

    const documentsReceived = REQUIRED_DOCUMENTS.filter(
      (document) => data.get(`document_${document}`) === "on",
    ) as DocumentType[];

    setBusy(true);
    setResult(null);

    const response = await createWalkInApplicationAction({
      applicationType,
      renewalFranchiseNumber: String(data.get("renewal_franchise_number") ?? ""),
      todaId: String(data.get("toda_id") ?? ""),
      operatorFirstName: String(data.get("operator_first_name") ?? ""),
      operatorMiddleName: String(data.get("operator_middle_name") ?? ""),
      operatorLastName: String(data.get("operator_last_name") ?? ""),
      operatorContactNumber: String(data.get("operator_contact_number") ?? ""),
      operatorEmail: String(data.get("operator_email") ?? ""),
      operatorAddressLine: String(data.get("operator_address_line") ?? ""),
      operatorBarangayCode: String(data.get("operator_barangay_code") ?? ""),
      operatorCitizenship: String(data.get("operator_citizenship") ?? ""),
      appliedRoute: String(data.get("applied_route") ?? ""),
      registeredOwner: String(data.get("registered_owner") ?? ""),
      ownershipType: String(data.get("ownership_type") ?? ""),
      ctcNumber: String(data.get("ctc_number") ?? ""),
      ctcIssuedAt: String(data.get("ctc_issued_at") ?? ""),
      ctcIssuedOn: String(data.get("ctc_issued_on") ?? ""),
      signatureTypedName: String(data.get("signature_typed_name") ?? ""),
      vehicleMake: String(data.get("vehicle_make") ?? ""),
      vehicleModel: String(data.get("vehicle_model") ?? ""),
      vehicleYear: Number(data.get("vehicle_year")),
      vehicleColor: String(data.get("vehicle_color") ?? ""),
      plateNumber: String(data.get("plate_number") ?? ""),
      engineNumber: String(data.get("engine_number") ?? ""),
      chassisNumber: String(data.get("chassis_number") ?? ""),
      seatingCapacity: Number(data.get("seating_capacity")),
      mtopNumber: String(data.get("mtop_number") ?? ""),
      bodyNumber: String(data.get("body_number") ?? ""),
      remarks: String(data.get("remarks") ?? ""),
      documentsReceived,
    });

    setBusy(false);
    setResult({
      ok: response.ok,
      message: response.message,
      applicationId: response.details?.applicationId as string | undefined,
      applicationNumber: response.details?.applicationNumber as string | undefined,
    });

    if (response.ok) {
      formEl.reset();
      setApplicationType("new");
      startTransition(() => router.refresh());
    }
  }

  return (
    <Card>
      <CardHeader
        title="Record a walk-in application"
        description="For an applicant at the counter who has no mobile account. The record stands on its own; no sign-in or e-mail is required."
        icon={UserPlus}
      />

      {result ? (
        <div className="mb-4">
          <Alert tone={result.ok ? "success" : "danger"}>
            {result.message}
            {result.ok && result.applicationId ? (
              <>
                {" "}
                <Link
                  className="font-medium underline"
                  href={`/staff/applications/${result.applicationId}`}
                >
                  Open application {result.applicationNumber}
                </Link>
                .
              </>
            ) : null}
          </Alert>
        </div>
      ) : null}

      {isDemoMode() ? (
        <div className="mb-4">
          <Alert tone="warning" title="Preview mode">
            Walk-in intake needs a live Supabase project. The form below shows the fields and
            validation the office will use.
          </Alert>
        </div>
      ) : null}

      <form ref={formRef} className="space-y-6" onSubmit={handleSubmit}>
        <section>
          <h3 className="mb-3 text-[0.875rem] font-semibold text-ink">Application</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Application type" htmlFor="walk-in-type">
              <select
                id="walk-in-type"
                name="application_type"
                className="sbtf-input"
                value={applicationType}
                onChange={(event) =>
                  setApplicationType(event.target.value === "renewal" ? "renewal" : "new")
                }
              >
                <option value="new">New franchise</option>
                <option value="renewal">Renewal</option>
              </select>
            </Field>

            <Field label="TODA" htmlFor="walk-in-toda">
              <select id="walk-in-toda" name="toda_id" className="sbtf-input" required defaultValue="">
                <option value="" disabled>
                  Select the accredited TODA
                </option>
                {todas.map((toda) => (
                  <option key={toda.id} value={toda.id}>
                    {toda.name} ({toda.code})
                  </option>
                ))}
              </select>
            </Field>

            {applicationType === "renewal" ? (
              <Field
                label="Franchise number being renewed"
                htmlFor="walk-in-renewal"
                hint="The existing record must be active and its plate must match the vehicle below."
              >
                <input
                  id="walk-in-renewal"
                  name="renewal_franchise_number"
                  className="sbtf-input"
                  placeholder="MAB-TR-2026-000001"
                  required
                />
              </Field>
            ) : null}
          </div>
        </section>

        <section>
          <h3 className="mb-3 text-[0.875rem] font-semibold text-ink">Applicant</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="First name" htmlFor="walk-in-first-name">
              <input
                id="walk-in-first-name"
                name="operator_first_name"
                className="sbtf-input"
                maxLength={80}
                required
              />
            </Field>
            <Field label="Middle name" htmlFor="walk-in-middle-name">
              <input
                id="walk-in-middle-name"
                name="operator_middle_name"
                className="sbtf-input"
                maxLength={80}
              />
            </Field>
            <Field label="Last name" htmlFor="walk-in-last-name">
              <input
                id="walk-in-last-name"
                name="operator_last_name"
                className="sbtf-input"
                maxLength={80}
                required
              />
            </Field>
            <Field label="Contact number" htmlFor="walk-in-contact">
              <input
                id="walk-in-contact"
                name="operator_contact_number"
                className="sbtf-input"
                inputMode="tel"
                placeholder="09XX XXX XXXX"
                maxLength={20}
                required
              />
            </Field>
            <Field label="E-mail (optional)" htmlFor="walk-in-email">
              <input
                id="walk-in-email"
                name="operator_email"
                type="email"
                className="sbtf-input"
                maxLength={160}
              />
            </Field>
            <Field label="Citizenship" htmlFor="walk-in-citizenship">
              <input
                id="walk-in-citizenship"
                name="operator_citizenship"
                className="sbtf-input"
                defaultValue="Filipino"
                maxLength={40}
              />
            </Field>
            <Field label="Address" htmlFor="walk-in-address">
              <input
                id="walk-in-address"
                name="operator_address_line"
                className="sbtf-input"
                maxLength={200}
                required
              />
            </Field>
            <Field label="Barangay" htmlFor="walk-in-barangay">
              <select id="walk-in-barangay" name="operator_barangay_code" className="sbtf-input" defaultValue="">
                <option value="">Not specified</option>
                {barangays.map((barangay) => (
                  <option key={barangay.code} value={barangay.code}>
                    {barangay.name ?? barangay.code}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Signature (typed name)"
              htmlFor="walk-in-signature"
              hint="Leave blank if the applicant signed the printed form."
            >
              <input
                id="walk-in-signature"
                name="signature_typed_name"
                className="sbtf-input"
                maxLength={120}
              />
            </Field>
          </div>
        </section>

        <section>
          <h3 className="mb-3 text-[0.875rem] font-semibold text-ink">Vehicle and franchise details</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Make" htmlFor="walk-in-make">
              <input
                id="walk-in-make"
                name="vehicle_make"
                className="sbtf-input"
                maxLength={60}
                required
              />
            </Field>
            <Field label="Model" htmlFor="walk-in-model">
              <input
                id="walk-in-model"
                name="vehicle_model"
                className="sbtf-input"
                maxLength={60}
                required
              />
            </Field>
            <Field label="Year model" htmlFor="walk-in-year">
              <input
                id="walk-in-year"
                name="vehicle_year"
                type="number"
                className="sbtf-input"
                min={1950}
                max={new Date().getFullYear() + 1}
                required
              />
            </Field>
            <Field label="Color" htmlFor="walk-in-color">
              <input
                id="walk-in-color"
                name="vehicle_color"
                className="sbtf-input"
                maxLength={40}
                required
              />
            </Field>
            <Field label="Plate number" htmlFor="walk-in-plate">
              <input
                id="walk-in-plate"
                name="plate_number"
                className="sbtf-input"
                maxLength={20}
                required
              />
            </Field>
            <Field label="Engine number" htmlFor="walk-in-engine">
              <input
                id="walk-in-engine"
                name="engine_number"
                className="sbtf-input"
                maxLength={40}
                required
              />
            </Field>
            <Field label="Chassis number" htmlFor="walk-in-chassis">
              <input
                id="walk-in-chassis"
                name="chassis_number"
                className="sbtf-input"
                maxLength={40}
                required
              />
            </Field>
            <Field label="Seating capacity" htmlFor="walk-in-capacity">
              <input
                id="walk-in-capacity"
                name="seating_capacity"
                type="number"
                className="sbtf-input"
                min={1}
                max={12}
                defaultValue={5}
                required
              />
            </Field>
            <Field label="MTOP number (optional)" htmlFor="walk-in-mtop">
              <input id="walk-in-mtop" name="mtop_number" className="sbtf-input" maxLength={60} />
            </Field>
            <Field label="Body number (optional)" htmlFor="walk-in-body">
              <input id="walk-in-body" name="body_number" className="sbtf-input" maxLength={60} />
            </Field>
            <Field label="Applied route / service area" htmlFor="walk-in-route">
              <input
                id="walk-in-route"
                name="applied_route"
                className="sbtf-input"
                maxLength={120}
              />
            </Field>
            <Field label="Type of ownership" htmlFor="walk-in-ownership">
              <select
                id="walk-in-ownership"
                name="ownership_type"
                className="sbtf-input"
                defaultValue="not_applicable"
              >
                <option value="single_proprietorship">Single proprietorship</option>
                <option value="cooperative">Cooperative</option>
                <option value="corporation">Corporation</option>
                <option value="not_applicable">Not applicable</option>
              </select>
            </Field>
            <Field
              label="Registered owner"
              htmlFor="walk-in-owner"
              hint="Required for a cooperative or corporation."
            >
              <input
                id="walk-in-owner"
                name="registered_owner"
                className="sbtf-input"
                maxLength={160}
              />
            </Field>
            <Field label="CTC number" htmlFor="walk-in-ctc">
              <input id="walk-in-ctc" name="ctc_number" className="sbtf-input" maxLength={40} />
            </Field>
            <Field label="CTC issued at" htmlFor="walk-in-ctc-at">
              <input
                id="walk-in-ctc-at"
                name="ctc_issued_at"
                className="sbtf-input"
                maxLength={120}
              />
            </Field>
            <Field label="CTC issued on" htmlFor="walk-in-ctc-on">
              <input id="walk-in-ctc-on" name="ctc_issued_on" type="date" className="sbtf-input" />
            </Field>
          </div>
        </section>

        <section>
          <h3 className="mb-1 text-[0.875rem] font-semibold text-ink">
            Documentary requirements received
          </h3>
          <p className="mb-3 text-[0.75rem] text-muted">
            Each requirement is recorded as a verified paper copy on file. There is no need to scan
            or upload anything for a walk-in.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {REQUIRED_DOCUMENTS.map((document) => (
              <label
                key={document}
                className="flex items-start gap-2 rounded-lg border border-line p-3 text-[0.8125rem] text-ink"
              >
                <input
                  type="checkbox"
                  name={`document_${document}`}
                  className="mt-0.5"
                  required
                />
                <span>{DOCUMENT_LABELS[document]}</span>
              </label>
            ))}
          </div>
        </section>

        <Field label="Remarks (optional)" htmlFor="walk-in-remarks">
          <textarea
            id="walk-in-remarks"
            name="remarks"
            className="sbtf-input min-h-[80px]"
            maxLength={1000}
            placeholder="Anything the next officer should know about this counter submission."
          />
        </Field>

        <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
          <Button type="submit" loading={busy} disabled={todas.length === 0}>
            <UserPlus className="h-4 w-4" />
            Record walk-in application
          </Button>
        </div>
      </form>
    </Card>
  );
}
