import { NextResponse } from "next/server";
import { AffairCaseError, type AffairCaseErrorCode } from "@/services/affairs/affair-case";

const STATUS: Record<AffairCaseErrorCode, number> = {
  CASE_NOT_FOUND: 404,
  AFFAIR_NOT_FOUND: 404,
  AFFAIR_IN_OTHER_CASE: 409,
  AFFAIR_NOT_IN_CASE: 409,
  SEVERAL_CASES: 409,
  TITLE_REQUIRED: 400,
  CONCURRENT_CHANGE: 409,
  CASE_CONFLICT_ON_MERGE: 409,
};

/** Maps a refusal of the case service to its HTTP answer; anything else is rethrown. */
export function affairCaseErrorResponse(error: unknown) {
  if (error instanceof AffairCaseError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: STATUS[error.code] }
    );
  }
  throw error;
}
