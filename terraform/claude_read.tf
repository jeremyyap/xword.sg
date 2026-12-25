# --- Access for Claude --------------------------------------------------------
# Lets a Claude cloud session run `cli.mjs pull` (the word list and the
# published and queued puzzles), queue puzzles and push word list changes. It
# can't delete anything or write to the site. Its access key is made by hand
# (aws iam create-access-key), so the secret stays out of the state. The user
# keeps its first name, since renaming it would replace it and its key.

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
      {
        # Queued puzzles go live at 10am on their date. The bucket keeps
        # overwritten ones for 30 days.
        Effect   = "Allow"
        Action   = "s3:PutObject"
        Resource = "${aws_s3_bucket.queue.arn}/crosswords/*"
      },
      {
        # For `cli.mjs push`. The bucket keeps the last 30 versions.
        Effect   = "Allow"
        Action   = "s3:PutObject"
        Resource = "${aws_s3_bucket.queue.arn}/wordlist/current.dict"
      },
    ]
  })
}
