// Saves players' feedback, served through CloudFront at /api/feedback/*.
// Unlike saves, it needs no login. Only the builder API can read it.

import { createFeedbackHandler } from "@jeremyyap/shared/lambda/feedback";
import { createFeedbackStore } from "@jeremyyap/shared/lambda/feedbackStore";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";

const { FEEDBACK_TABLE, FEEDBACK_LIMIT_KEY } = process.env;

export const handler = createFeedbackHandler({
  store: createFeedbackStore(new DynamoDBClient({}), FEEDBACK_TABLE),
  limitKey: FEEDBACK_LIMIT_KEY,
});
