# Builder API: one Lambda behind the site's CloudFront distribution at
# /api/builder/* (lambda_builder/). Like the saves API, its function URL only
# accepts requests signed by CloudFront, and it checks the Auth0 token itself.

variable "BUILDER_ADMINS" {
  description = "Auth0 user IDs (sub) allowed to use the builder, comma-separated. Empty means nobody."
  type        = string
  default     = ""
  sensitive   = true
}

data "archive_file" "lambda_builder" {
  type        = "zip"
  source_dir  = "${path.module}/../lambda_builder"
  output_path = "${path.module}/lambda_builder.zip"
  excludes    = ["test", "cli.mjs"]
}

resource "aws_iam_role" "builder" {
  name = "xword_builder"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "builder" {
  name = "xword_builder_puzzles"
  role = aws_iam_role.builder.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        # Listing also makes a missing puzzle a 404 rather than access denied.
        Sid      = "ListPuzzles"
        Effect   = "Allow"
        Action   = "s3:ListBucket"
        Resource = [aws_s3_bucket.queue.arn, aws_s3_bucket.site.arn]
      },
      {
        Sid      = "QueuedPuzzles"
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = "${aws_s3_bucket.queue.arn}/crosswords/*"
      },
      {
        # A cache of past answers and clues, rebuilt from the puzzles.
        Sid      = "ClueIndex"
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject"]
        Resource = "${aws_s3_bucket.queue.arn}/index/*"
      },
      {
        # The private word list and its earlier versions (the bucket keeps
        # them); no deleting.
        Sid      = "WordList"
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:GetObjectVersion", "s3:PutObject"]
        Resource = "${aws_s3_bucket.queue.arn}/wordlist/*"
      },
      {
        Sid      = "WordListVersions"
        Effect   = "Allow"
        Action   = "s3:ListBucketVersions"
        Resource = aws_s3_bucket.queue.arn
        Condition = {
          StringLike = { "s3:prefix" = "wordlist/*" }
        }
      },
      {
        # Published puzzles can be edited but not removed; the site's own
        # files are out of reach.
        Sid      = "PublishedPuzzles"
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject"]
        Resource = "${aws_s3_bucket.site.arn}/crosswords/*"
      },
      {
        Sid      = "RefreshCache"
        Effect   = "Allow"
        Action   = "cloudfront:CreateInvalidation"
        Resource = aws_cloudfront_distribution.site.arn
      },
      {
        Sid      = "FindDistribution"
        Effect   = "Allow"
        Action   = "cloudfront:ListDistributions"
        Resource = "*"
      },
    ]
  })
}

resource "aws_iam_role_policy_attachment" "builder_logs" {
  role       = aws_iam_role.builder.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_cloudwatch_log_group" "builder" {
  name              = "/aws/lambda/xword_builder"
  retention_in_days = 14
}

resource "aws_lambda_function" "builder" {
  function_name    = "xword_builder"
  filename         = data.archive_file.lambda_builder.output_path
  source_code_hash = data.archive_file.lambda_builder.output_base64sha256
  role             = aws_iam_role.builder.arn
  handler          = "index.handler"
  runtime          = "nodejs26.x"
  memory_size      = 256
  timeout          = 15

  # One person uses it; this caps the cost of a flood of requests.
  reserved_concurrent_executions = 2

  environment {
    variables = {
      QUEUE_BUCKET   = aws_s3_bucket.queue.id
      SITE_BUCKET    = aws_s3_bucket.site.id
      FEEDBACK_TABLE = aws_dynamodb_table.feedback.name
      # Not the distribution's ID: the distribution depends on this function,
      # so the function finds it by its domain instead.
      SITE_DOMAIN  = var.domain
      AUDIENCE     = auth0_resource_server.api_xword_sg.identifier
      JWKS_URI     = "https://${local.auth0_tenant_domain}/.well-known/jwks.json"
      TOKEN_ISSUER = join(",", local.auth0_issuers)
      ADMINS       = var.BUILDER_ADMINS
    }
  }

  depends_on = [aws_cloudwatch_log_group.builder]
}

resource "aws_lambda_function_url" "builder" {
  function_name      = aws_lambda_function.builder.function_name
  authorization_type = "AWS_IAM"
}

resource "aws_cloudfront_origin_access_control" "builder" {
  name                              = "xword-builder"
  origin_access_control_origin_type = "lambda"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# CloudFront needs both permissions to call a function URL.
resource "aws_lambda_permission" "builder_cloudfront_url" {
  statement_id           = "AllowCloudFrontInvokeFunctionUrl"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.builder.function_name
  principal              = "cloudfront.amazonaws.com"
  source_arn             = aws_cloudfront_distribution.site.arn
  function_url_auth_type = "AWS_IAM"
}

resource "aws_lambda_permission" "builder_cloudfront_invoke" {
  statement_id             = "AllowCloudFrontInvokeFunction"
  action                   = "lambda:InvokeFunction"
  function_name            = aws_lambda_function.builder.function_name
  principal                = "cloudfront.amazonaws.com"
  source_arn               = aws_cloudfront_distribution.site.arn
  invoked_via_function_url = true
}

# The builder downloads the word list straight from the queue bucket, through
# a signed link from the API, so the bucket must allow the site to read it.
resource "aws_s3_bucket_cors_configuration" "queue" {
  bucket = aws_s3_bucket.queue.id

  cors_rule {
    allowed_methods = ["GET"]
    allowed_origins = [local.site_url, "http://localhost:5173"]
    allowed_headers = ["*"]
    max_age_seconds = 3600
  }
}
