import { CARRIED_FORWARD_METHOD, MAX_SUBTOPICS_PER_REVISION } from "@/config/measure-subtopics";
import type { MeasureSubtopicAssignmentStatus } from "@/generated/prisma";

type Assignment = {
  subtopicId: string;
  status: MeasureSubtopicAssignmentStatus;
  method: string;
  subtopic: { label: string; active: boolean };
};

/**
 * Subtopics a correction inherited from the text it replaces, waiting for a human to confirm them.
 *
 * Bounded by the room left under MAX_SUBTOPICS_PER_REVISION: they are offered ticked, so offering
 * one too many would make the default publication a refused one.
 */
export function listCarriedSubtopics(
  assignments: Assignment[]
): Array<{ id: string; label: string }> {
  const approvedCount = assignments.filter((item) => item.status === "APPROVED").length;
  return assignments
    .filter(
      (item) =>
        item.status === "SUGGESTED" &&
        item.method === CARRIED_FORWARD_METHOD &&
        item.subtopic.active
    )
    .slice(0, Math.max(0, MAX_SUBTOPICS_PER_REVISION - approvedCount))
    .map((item) => ({ id: item.subtopicId, label: item.subtopic.label }));
}
