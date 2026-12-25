# --- Read-only access for Claude ---------------------------------------------
# Lets a Claude cloud session run `cli.mjs pull`: the word list and the
# published and queued puzzles, and nothing else. Its access key is made by
# hand (aws iam create-access-key), so the secret stays out of the state.

resource "aws_iam_user" "claude_read" {
  name = "xword-claude-read"
}

resource "aws_iam_user_policy" "claude_read" {
  name = "xword-claude-read"
  user = aws_iam_user.claude_read.name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = "s3:ListBucket"
        Resource = [aws_s3_bucket.queue.arn, aws_s3_bucket.site.arn]
      },
      {
        Effect = "Allow"
        Action = "s3:GetObject"
        Resource = [
          "${aws_s3_bucket.queue.arn}/crosswords/*",
          "${aws_s3_bucket.queue.arn}/index/*",
          "${aws_s3_bucket.queue.arn}/wordlist/*",
          "${aws_s3_bucket.site.arn}/crosswords/*",
        ]
      },
    ]
  })
}
