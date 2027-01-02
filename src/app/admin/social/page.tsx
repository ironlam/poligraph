import {
  countStaleSocialPosts,
  STALE_SOCIAL_POST_DAYS,
  staleSocialPostCutoff,
} from "@/services/social/bulk-reject";
import { SocialReviewClient } from "./SocialReviewClient";

export default async function AdminSocialPage() {
  // The count and the batch share this cutoff: the button rejects the posts it announced.
  const cutoff = staleSocialPostCutoff();
  const staleCount = await countStaleSocialPosts(cutoff);
  return (
    <SocialReviewClient
      staleCount={staleCount}
      staleCutoff={cutoff.toISOString()}
      staleDays={STALE_SOCIAL_POST_DAYS}
    />
  );
}
