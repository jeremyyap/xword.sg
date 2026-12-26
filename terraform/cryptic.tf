# --- Cryptic SG ----------------------------------------------------------------
# A cryptic clue a day at cryptic.jeremyy.dev: a site bucket behind its own
# CloudFront distribution, the editor API at /api/editor/*, and a publisher
# that runs at 8am. Clues wait in the shared queue bucket under cryptics/.
# Another function serves each clue's own page, for previews of shared links.
# All three are in lambda_cryptic/.
#
# DNS is in Cloudflare (jeremyyap/jeremyyap.github.io, terraform/), with no
# hosted zone here, as each one costs $0.50 a month. So the domain takes two
# deploys:
#   1. Deploy with cryptic_domain_ready = false. The site is up on its
#      cloudfront.net address (cryptic_dns_records says which).
#   2. Add the records in cryptic_dns_records to Cloudflare, DNS-only. Set
#      cryptic_domain_ready to true and deploy again.

variable "cryptic_domain" {
  description = "Cryptic SG's domain."
  type        = string
  default     = "cryptic.jeremyy.dev"
}

variable "cryptic_domain_ready" {
  description = "Whether cryptic_dns_records have been added in Cloudflare."
  type        = bool
  default     = false
}

variable "CRYPTIC_TELEGRAM_CHAT_ID" {
  description = "The Telegram chat told about each new clue. Empty means none."
  type        = string
  default     = ""
  sensitive   = true
}

locals {
  cryptic_url = "https://${var.cryptic_domain}"
}

output "cryptic_dns_records" {
  description = "CNAME records to add in Cloudflare, DNS-only: the certificate's check and the site."
  value = merge(
    {
      for o in aws_acm_certificate.cryptic.domain_validation_options :
      o.resource_record_name => o.resource_record_value
    },
    { (var.cryptic_domain) = aws_cloudfront_distribution.cryptic.domain_name },
  )
}

# --- Certificate ---------------------------------------------------------------

resource "aws_acm_certificate" "cryptic" {
  domain_name       = var.cryptic_domain
  validation_method = "DNS"
  provider          = aws.us-east-1

  lifecycle {
    create_before_destroy = true
  }
}

# Waits until the certificate is issued, once its record is in Cloudflare.
resource "aws_acm_certificate_validation" "cryptic" {
  count = var.cryptic_domain_ready ? 1 : 0

  provider        = aws.us-east-1
  certificate_arn = aws_acm_certificate.cryptic.arn
}

# --- Site ------------------------------------------------------------------------

# The site and published clues. Private: only CloudFront reads it (OAC).
resource "aws_s3_bucket" "cryptic" {
  bucket = var.cryptic_domain
}

resource "aws_s3_bucket_public_access_block" "cryptic" {
  bucket                  = aws_s3_bucket.cryptic.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

data "aws_iam_policy_document" "cryptic_site" {
  statement {
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.cryptic.arn}/*"]

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.cryptic.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "cryptic" {
  bucket = aws_s3_bucket.cryptic.id
  policy = data.aws_iam_policy_document.cryptic_site.json

  depends_on = [aws_s3_bucket_public_access_block.cryptic]
}

resource "aws_s3_object" "cryptic_dist" {
  for_each = toset([
    for file in fileset("../dist-cryptic/", "**") : file if !startswith(file, "cryptics")
  ])
  key          = each.value
  bucket       = aws_s3_bucket.cryptic.id
  source       = "../dist-cryptic/${each.value}"
  etag         = filemd5("../dist-cryptic/${each.value}")
  content_type = lookup(local.mime_types, regex("[^.]+$", each.value), "application/octet-stream")
  # Files in assets/ are named after their contents. The rest are checked
  # every minute, so a deploy needn't clear CloudFront's cache.
  cache_control = startswith(each.value, "assets/") ? "public, max-age=31536000, immutable" : "public, max-age=60"
}

resource "aws_cloudfront_origin_access_control" "cryptic" {
  name                              = var.cryptic_domain
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_function" "cryptic_pages" {
  name    = "cryptic-pages"
  runtime = "cloudfront-js-2.0"
  comment = "Map /editor to its index.html"
  publish = true
  code    = file("${path.module}/functions/cryptic_pages.js")
}

resource "aws_cloudfront_distribution" "cryptic" {
  origin {
    domain_name              = aws_s3_bucket.cryptic.bucket_regional_domain_name
    origin_id                = "site"
    origin_access_control_id = aws_cloudfront_origin_access_control.cryptic.id
  }

  origin {
    domain_name              = trimsuffix(trimprefix(aws_lambda_function_url.cryptic_editor.function_url, "https://"), "/")
    origin_id                = "editor"
    origin_access_control_id = aws_cloudfront_origin_access_control.cryptic_editor.id

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  origin {
    domain_name              = trimsuffix(trimprefix(aws_lambda_function_url.cryptic_page.function_url, "https://"), "/")
    origin_id                = "page"
    origin_access_control_id = aws_cloudfront_origin_access_control.cryptic_editor.id

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  enabled             = true
  is_ipv6_enabled     = true
  default_root_object = "index.html"

  aliases = var.cryptic_domain_ready ? [var.cryptic_domain] : []

  default_cache_behavior {
    cache_policy_id        = "658327ea-f89d-4fab-a63d-7e88639e58f6" # CachingOptimized
    compress               = true
    cached_methods         = ["GET", "HEAD"]
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    viewer_protocol_policy = "redirect-to-https"
    target_origin_id       = "site"

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.cryptic_pages.arn
    }
  }

  ordered_cache_behavior {
    path_pattern             = "/api/editor/*"
    target_origin_id         = "editor"
    viewer_protocol_policy   = "https-only"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad" # CachingDisabled
    origin_request_policy_id = "b689b0a8-53d0-40ab-baf2-68738e2966ac" # AllViewerExceptHostHeader
  }

  # A clue's own page, /YYYY-MM-DD, and its picture, /YYYY-MM-DD.png.
  ordered_cache_behavior {
    path_pattern           = "/20??-??-??*"
    target_origin_id       = "page"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true
    cache_policy_id        = "658327ea-f89d-4fab-a63d-7e88639e58f6" # CachingOptimized
  }

  viewer_certificate {
    cloudfront_default_certificate = !var.cryptic_domain_ready
    acm_certificate_arn            = one(aws_acm_certificate_validation.cryptic[*].certificate_arn)
    minimum_protocol_version       = var.cryptic_domain_ready ? "TLSv1.2_2021" : null
    ssl_support_method             = var.cryptic_domain_ready ? "sni-only" : null
  }

  restrictions {
    geo_restriction {
      locations        = []
      restriction_type = "none"
    }
  }
}

# --- Functions -------------------------------------------------------------------

data "archive_file" "lambda_cryptic" {
  type        = "zip"
  source_dir  = "${path.module}/../lambda_cryptic"
  output_path = "${path.module}/lambda_cryptic.zip"
  excludes    = ["test", "clue.d.mts", "tiles.d.mts"]
}

locals {
  # The access of the functions that handle the queue; both also list and read
  # every clue.
  cryptic_functions = {
    editor = [
      {
        # The queue bucket keeps removed clues for 30 days.
        Effect   = "Allow"
        Action   = ["s3:PutObject", "s3:DeleteObject"]
        Resource = "${aws_s3_bucket.queue.arn}/cryptics/*"
      },
      {
        # Published clues can be edited but not removed; the site's own files
        # are out of reach.
        Effect   = "Allow"
        Action   = ["s3:PutObject"]
        Resource = "${aws_s3_bucket.cryptic.arn}/cryptics/*"
      },
    ]
    publish = [
      {
        Effect   = "Allow"
        Action   = ["s3:PutObject"]
        Resource = "${aws_s3_bucket.cryptic.arn}/cryptics/*"
      },
    ]
  }
}

resource "aws_iam_role" "cryptic" {
  for_each = local.cryptic_functions

  name = "cryptic_${each.key}"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "cryptic" {
  for_each = local.cryptic_functions

  name = "cryptic_${each.key}_clues"
  role = aws_iam_role.cryptic[each.key].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat([
      {
        # Listing also makes a missing clue a 404 rather than access denied.
        Effect   = "Allow"
        Action   = ["s3:ListBucket"]
        Resource = [aws_s3_bucket.queue.arn, aws_s3_bucket.cryptic.arn]
      },
      {
        Effect = "Allow"
        Action = ["s3:GetObject"]
        Resource = [
          "${aws_s3_bucket.queue.arn}/cryptics/*",
          "${aws_s3_bucket.cryptic.arn}/cryptics/*",
        ]
      },
    ], each.value)
  })
}

resource "aws_iam_role_policy_attachment" "cryptic_logs" {
  for_each = local.cryptic_functions

  role       = aws_iam_role.cryptic[each.key].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_cloudwatch_log_group" "cryptic" {
  for_each = local.cryptic_functions

  name              = "/aws/lambda/cryptic_${each.key}"
  retention_in_days = 14
}

# The editor API. Like the builder's, its function URL only accepts requests
# signed by CloudFront, and it checks the Auth0 token itself.
resource "aws_lambda_function" "cryptic_editor" {
  function_name    = "cryptic_editor"
  filename         = data.archive_file.lambda_cryptic.output_path
  source_code_hash = data.archive_file.lambda_cryptic.output_base64sha256
  role             = aws_iam_role.cryptic["editor"].arn
  handler          = "index.handler"
  runtime          = "nodejs26.x"
  memory_size      = 256
  timeout          = 15

  # One person uses it; this caps the cost of a flood of requests.
  reserved_concurrent_executions = 2

  environment {
    variables = {
      QUEUE_BUCKET = aws_s3_bucket.queue.id
      SITE_BUCKET  = aws_s3_bucket.cryptic.id
      AUDIENCE     = auth0_resource_server.api_xword_sg.identifier
      JWKS_URI     = aws_lambda_function.builder.environment[0].variables.JWKS_URI
      TOKEN_ISSUER = aws_lambda_function.builder.environment[0].variables.TOKEN_ISSUER
      ADMINS       = var.BUILDER_ADMINS
    }
  }

  depends_on = [aws_cloudwatch_log_group.cryptic]
}

resource "aws_lambda_function_url" "cryptic_editor" {
  function_name      = aws_lambda_function.cryptic_editor.function_name
  authorization_type = "AWS_IAM"
}

resource "aws_cloudfront_origin_access_control" "cryptic_editor" {
  name                              = "cryptic-editor"
  origin_access_control_origin_type = "lambda"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# CloudFront needs both permissions to call a function URL.
resource "aws_lambda_permission" "cryptic_editor_url" {
  statement_id           = "AllowCloudFrontInvokeFunctionUrl"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.cryptic_editor.function_name
  principal              = "cloudfront.amazonaws.com"
  source_arn             = aws_cloudfront_distribution.cryptic.arn
  function_url_auth_type = "AWS_IAM"
}

resource "aws_lambda_permission" "cryptic_editor_invoke" {
  statement_id             = "AllowCloudFrontInvokeFunction"
  action                   = "lambda:InvokeFunction"
  function_name            = aws_lambda_function.cryptic_editor.function_name
  principal                = "cloudfront.amazonaws.com"
  source_arn               = aws_cloudfront_distribution.cryptic.arn
  invoked_via_function_url = true
}

# Each clue's page and picture. It's public, so it can only read the site.
resource "aws_iam_role" "cryptic_page" {
  name = "cryptic_page"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "cryptic_page" {
  name = "cryptic_page_site"
  role = aws_iam_role.cryptic_page.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        # Listing also makes a missing clue a 404 rather than access denied.
        Effect   = "Allow"
        Action   = ["s3:ListBucket"]
        Resource = aws_s3_bucket.cryptic.arn
      },
      {
        Effect   = "Allow"
        Action   = ["s3:GetObject"]
        Resource = "${aws_s3_bucket.cryptic.arn}/*"
      },
    ]
  })
}

resource "aws_iam_role_policy_attachment" "cryptic_page_logs" {
  role       = aws_iam_role.cryptic_page.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_cloudwatch_log_group" "cryptic_page" {
  name              = "/aws/lambda/cryptic_page"
  retention_in_days = 14
}

resource "aws_lambda_function" "cryptic_page" {
  function_name    = "cryptic_page"
  filename         = data.archive_file.lambda_cryptic.output_path
  source_code_hash = data.archive_file.lambda_cryptic.output_base64sha256
  role             = aws_iam_role.cryptic_page.arn
  handler          = "index.page"
  runtime          = "nodejs26.x"
  # Mostly for the CPU that comes with it: chat apps don't wait long for a
  # picture.
  memory_size = 1024
  timeout     = 15

  # CloudFront caches the answers; this caps the cost of a flood of requests.
  reserved_concurrent_executions = 5

  environment {
    variables = {
      SITE_BUCKET = aws_s3_bucket.cryptic.id
      SITE_URL    = local.cryptic_url
    }
  }

  depends_on = [aws_cloudwatch_log_group.cryptic_page]
}

resource "aws_lambda_function_url" "cryptic_page" {
  function_name      = aws_lambda_function.cryptic_page.function_name
  authorization_type = "AWS_IAM"
}

resource "aws_lambda_permission" "cryptic_page_url" {
  statement_id           = "AllowCloudFrontInvokeFunctionUrl"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.cryptic_page.function_name
  principal              = "cloudfront.amazonaws.com"
  source_arn             = aws_cloudfront_distribution.cryptic.arn
  function_url_auth_type = "AWS_IAM"
}

resource "aws_lambda_permission" "cryptic_page_invoke" {
  statement_id             = "AllowCloudFrontInvokeFunction"
  action                   = "lambda:InvokeFunction"
  function_name            = aws_lambda_function.cryptic_page.function_name
  principal                = "cloudfront.amazonaws.com"
  source_arn               = aws_cloudfront_distribution.cryptic.arn
  invoked_via_function_url = true
}

# The publisher, run by the same daily rule as the crossword's.
resource "aws_lambda_function" "cryptic_publish" {
  function_name    = "cryptic_publish"
  filename         = data.archive_file.lambda_cryptic.output_path
  source_code_hash = data.archive_file.lambda_cryptic.output_base64sha256
  role             = aws_iam_role.cryptic["publish"].arn
  handler          = "index.publish"
  runtime          = "nodejs26.x"
  memory_size      = 256
  timeout          = 30

  environment {
    variables = {
      QUEUE_BUCKET       = aws_s3_bucket.queue.id
      SITE_BUCKET        = aws_s3_bucket.cryptic.id
      SITE_URL           = local.cryptic_url
      TELEGRAM_BOT_TOKEN = var.TELEGRAM_BOT_TOKEN
      TELEGRAM_CHAT_ID   = var.CRYPTIC_TELEGRAM_CHAT_ID
    }
  }

  depends_on = [aws_cloudwatch_log_group.cryptic]
}

resource "aws_cloudwatch_event_target" "cryptic_publish" {
  rule = aws_cloudwatch_event_rule.publish_daily.name
  arn  = aws_lambda_function.cryptic_publish.arn
}

resource "aws_lambda_permission" "cryptic_publish" {
  statement_id  = "AllowExecutionFromCloudWatch"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.cryptic_publish.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.publish_daily.arn
}
