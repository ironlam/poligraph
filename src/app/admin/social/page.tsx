import { countStaleSocialPosts, STALE_SOCIAL_POST_DAYS } from "@/services/social/bulk-reject";
import { SocialReviewClient } from "./SocialReviewClient";

export default async function AdminSocialPage() {
  const staleCount = await countStaleSocialPosts();
  return <SocialReviewClient staleCount={staleCount} staleDays={STALE_SOCIAL_POST_DAYS} />;
}
