import type {
  AffairEventStatus,
  AffairEventType,
  DatePrecision,
  EventOccurrence,
  EventOutcome,
  EventSourceKind,
} from "@/generated/prisma";

/** Étape telle que la page la passe au client : dates en chaînes ISO. */
export type SerializedAffairEvent = {
  id: string;
  type: AffairEventType;
  status: AffairEventStatus;
  date: string;
  datePrecision: DatePrecision;
  dateEnd: string | null;
  occurrence: EventOccurrence;
  outcome: EventOutcome | null;
  title: string;
  court: string | null;
  description: string | null;
  sourceUrl: string | null;
  sourceTitle: string | null;
  sourceKind: EventSourceKind | null;
  incidental: boolean;
  corroborationUrl: string | null;
  retractionReason: string | null;
};
