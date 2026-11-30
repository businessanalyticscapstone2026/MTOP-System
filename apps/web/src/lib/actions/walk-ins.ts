"use server";

import { revalidatePath } from "next/cache";

import { createClient } from "@/lib/supabase/server";
import { isDemoMode } from "@/lib/env";
import { DEMO_WRITE_BLOCKED, type ActionState } from "@/lib/actions/types";
import type { DocumentType } from "@/types/database";

export interface WalkInApplicationInput {
  applicationType: "new" | "renewal";
  renewalFranchiseNumber?: string;
  todaId: string;
  operatorFirstName: string;
  operatorMiddleName?: string;
  operatorLastName: string;
  operatorContactNumber: string;
  operatorEmail?: string;
  operatorAddressLine: string;
  operatorBarangayCode?: string;
  operatorCitizenship?: string;
  appliedRoute?: string;
  registeredOwner?: string;
  ownershipType?: string;
  ctcNumber?: string;
  ctcIssuedAt?: string;
  ctcIssuedOn?: string;
  signatureTypedName?: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: number;
  vehicleColor: string;
  plateNumber: string;
  engineNumber: string;
  chassisNumber: string;
  seatingCapacity: number;
  mtopNumber?: string;
  bodyNumber?: string;
  remarks?: string;
  documentsReceived: DocumentType[];
}

function optional(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Records a counter application for a walk-in applicant without an account.
 *
 * The RPC re-validates the staff role, the TODA, the vehicle, the renewal
 * predecessor and the list of documents physically received. The browser form
 * is only a convenience layer.
 */
export async function createWalkInApplicationAction(
  input: WalkInApplicationInput,
): Promise<ActionState> {
  if (isDemoMode()) return DEMO_WRITE_BLOCKED;

  if (input.documentsReceived.length === 0) {
    return { ok: false, message: "Confirm the documentary requirements received at the counter." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("rpc_staff_create_walk_in_application", {
    p_payload: {
      application_type: input.applicationType,
      renewal_franchise_number: optional(input.renewalFranchiseNumber),
      toda_id: input.todaId,
      operator_first_name: input.operatorFirstName.trim(),
      operator_middle_name: optional(input.operatorMiddleName),
      operator_last_name: input.operatorLastName.trim(),
      operator_contact_number: input.operatorContactNumber.trim(),
      operator_email: optional(input.operatorEmail),
      operator_address_line: input.operatorAddressLine.trim(),
      operator_barangay_code: optional(input.operatorBarangayCode),
      operator_citizenship: optional(input.operatorCitizenship),
      applied_route: optional(input.appliedRoute),
      registered_owner: optional(input.registeredOwner),
      ownership_type: optional(input.ownershipType),
      ctc_number: optional(input.ctcNumber),
      ctc_issued_at: optional(input.ctcIssuedAt),
      ctc_issued_on: optional(input.ctcIssuedOn),
      signature_typed_name: optional(input.signatureTypedName),
      vehicle_make: input.vehicleMake.trim(),
      vehicle_model: input.vehicleModel.trim(),
      vehicle_year: input.vehicleYear,
      vehicle_color: input.vehicleColor.trim(),
      plate_number: input.plateNumber.trim(),
      engine_number: input.engineNumber.trim(),
      chassis_number: input.chassisNumber.trim(),
      seating_capacity: input.seatingCapacity,
      mtop_number: optional(input.mtopNumber),
      body_number: optional(input.bodyNumber),
      remarks: optional(input.remarks),
      documents_received: input.documentsReceived,
    },
  });

  revalidatePath("/staff");
  revalidatePath("/staff/walk-ins");
  revalidatePath("/staff/applications");

  if (error) return { ok: false, message: error.message };

  const application = (Array.isArray(data) ? data[0] : data) as
    | { id?: string; application_number?: string }
    | null;

  revalidatePath(`/staff/applications/${application?.id ?? ""}`);

  return {
    ok: true,
    message: `Walk-in application ${application?.application_number ?? ""} recorded.`.trim(),
    details: {
      applicationId: application?.id,
      applicationNumber: application?.application_number,
    },
  };
}
