# Lambda function to publish new crossword daily
data "archive_file" "lambda_publish_crossword" {
  type        = "zip"
  source_dir  = "${path.module}/../lambda_publish_crossword"
  output_path = "${path.module}/lambda_publish_crossword.zip"
}

variable "TELEGRAM_BOT_TOKEN" {
  sensitive = true
}
variable "TELEGRAM_CHAT_ID" {
  sensitive = true
}

resource "aws_lambda_function" "publish_crossword" {
  filename      = data.archive_file.lambda_publish_crossword.output_path
  function_name = "publish_crossword"
  role          = aws_iam_role.publisher.arn
  handler       = "main.lambda_handler"
  timeout       = 10

  source_code_hash = data.archive_file.lambda_publish_crossword.output_base64sha256

  runtime = "python3.11"

  depends_on = [aws_cloudwatch_log_group.publish_crossword]

  environment {
    variables = {
      SOURCE_BUCKET              = aws_s3_bucket.queue.id
      DESTINATION_BUCKET         = aws_s3_bucket.site.id
      CLOUDFRONT_DISTRIBUTION_ID = aws_cloudfront_distribution.site.id
      SITE_URL                   = local.site_url
      TELEGRAM_BOT_TOKEN         = var.TELEGRAM_BOT_TOKEN
      TELEGRAM_CHAT_ID           = var.TELEGRAM_CHAT_ID
    }
  }
}

resource "aws_iam_role" "publisher" {
  name               = "crossword_publisher"
  assume_role_policy = <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Action": "sts:AssumeRole",
      "Principal": {
        "Service": "lambda.amazonaws.com"
      },
      "Effect": "Allow",
      "Sid": ""
    }
  ]
}
EOF
}

data "aws_iam_policy_document" "publisher" {
  statement {
    sid       = "putObject"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.site.arn}/*"]
  }

  statement {
    sid       = "getObject"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.queue.arn}/*"]
  }

  statement {
    sid       = "createInvalidation"
    actions   = ["cloudfront:CreateInvalidation"]
    resources = [aws_cloudfront_distribution.site.arn]
  }
}

resource "aws_iam_policy" "publisher_s3_bucket_access" {
  name   = "crossword-publisher-s3-bucket-access"
  policy = data.aws_iam_policy_document.publisher.json
}

resource "aws_iam_role_policy_attachment" "publisher_s3_bucket_access" {
  role       = aws_iam_role.publisher.id
  policy_arn = aws_iam_policy.publisher_s3_bucket_access.arn
}

# 8am in Singapore is midnight UTC. Cryptic SG's publisher runs on it too.
resource "aws_cloudwatch_event_rule" "publish_daily" {
  name                = "publish-daily"
  description         = "Fires every day at 8 AM in Singapore"
  schedule_expression = "cron(0 0 * * ? *)"
}

resource "aws_cloudwatch_event_target" "publish_daily" {
  rule = aws_cloudwatch_event_rule.publish_daily.name
  arn  = aws_lambda_function.publish_crossword.arn
}

resource "aws_lambda_permission" "allow_cloudwatch_to_publish" {
  statement_id  = "AllowExecutionFromCloudWatch"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.publish_crossword.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.publish_daily.arn
}

resource "aws_cloudwatch_log_group" "publish_crossword" {
  name              = "/aws/lambda/publish_crossword"
  retention_in_days = 14
}

resource "aws_iam_role_policy_attachment" "publisher_logs" {
  role       = aws_iam_role.publisher.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}
