"use client";

import React from "react";
import { AccessReviewsClient } from "@/components/reviews/access-reviews-client";
import { useAccessHub } from "@/lib/db/use-access-hub";
import { canRunAccessReview } from "@/lib/rbac/permissions";

export default function AccessReviewsPage() {
  const { db, currentUser } = useAccessHub();

  const activeTools = db.tools.filter((t) => !t.archived);

  return (
    <AccessReviewsClient
      campaigns={db.reviews}
      tools={activeTools}
      users={db.users}
      canRunReview={canRunAccessReview(currentUser)}
    />
  );
}

