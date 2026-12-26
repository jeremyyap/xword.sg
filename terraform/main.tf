terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }

    auth0 = {
      source  = "auth0/auth0"
      version = ">= 1.1.1"
    }
  }

  required_version = ">= 1.10"

  backend "s3" {
    bucket = "terraform.jeremyy.dev"
    key    = "xword/terraform.tfstate"
    region = "ap-southeast-1"
    # Lock state with a .tflock object next to it (Terraform 1.10+).
    use_lockfile = true
  }
}

provider "aws" {
  region = "ap-southeast-1"
}

provider "aws" {
  alias  = "us-east-1"
  region = "us-east-1"
}

variable "domain" {
  description = "The site's domain. The API is served at api.<domain>."
  type        = string
  default     = "xword.jeremyy.dev"
}

locals {
  # Only the Auth0 API identifier now; the API itself is served at /api/* on
  # the site's own domain.
  api_domain = "api.${var.domain}"
  site_url   = "https://${var.domain}"

  mime_types = {
    "html"        = "text/html"
    "css"         = "text/css"
    "js"          = "text/javascript"
    "json"        = "application/json"
    "webmanifest" = "application/manifest+json"
    "woff2"       = "font/woff2"
    "svg"         = "image/svg+xml"
    "png"         = "image/png"
    "ico"         = "image/x-icon"
    "dict"        = "text/plain; charset=utf-8"
  }
}

# --- DNS ---------------------------------------------------------------------
# jeremyy.dev's DNS is on Cloudflare (jeremyyap/jeremyyap.github.io, terraform/),
# which delegates this subdomain here with NS records for these name servers.

resource "aws_route53_zone" "xword" {
  name = var.domain
}

output "name_servers" {
  description = "Add these as NS records for the domain in Cloudflare."
  value       = aws_route53_zone.xword.name_servers
}

# --- Certificate (CloudFront and edge API domains need us-east-1) --------------

resource "aws_acm_certificate" "cert" {
  domain_name               = var.domain
  subject_alternative_names = ["*.${var.domain}"]
  validation_method         = "DNS"
  provider                  = aws.us-east-1

  lifecycle {
    create_before_destroy = true
  }
}

# The apex and the wildcard need the same validation record, so the second
# write overwrites the first with identical values (allow_overwrite).
resource "aws_route53_record" "cert_validation" {
  for_each = {
    for o in aws_acm_certificate.cert.domain_validation_options : o.domain_name => o
  }

  allow_overwrite = true
  zone_id         = aws_route53_zone.xword.zone_id
  name            = each.value.resource_record_name
  type            = each.value.resource_record_type
  records         = [each.value.resource_record_value]
  ttl             = 60
}

# Waits until the certificate is issued, so nothing uses it before then.
resource "aws_acm_certificate_validation" "cert" {
  provider                = aws.us-east-1
  certificate_arn         = aws_acm_certificate.cert.arn
  validation_record_fqdns = [for r in aws_route53_record.cert_validation : r.fqdn]
}

# --- Buckets -----------------------------------------------------------------

# Puzzles are uploaded here ahead of time as crosswords/YYYY-MM-DD.json.
resource "aws_s3_bucket" "queue" {
  bucket = "queue.${var.domain}"
}

# Every write keeps the previous copy, so the word list and queued puzzles
# can be restored after a bad save. The lifecycle rules below bound how many.
resource "aws_s3_bucket_versioning" "queue" {
  bucket = aws_s3_bucket.queue.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "queue" {
  bucket     = aws_s3_bucket.queue.id
  depends_on = [aws_s3_bucket_versioning.queue]

  # The builder offers the last 30 versions of the word list to restore.
  rule {
    id     = "wordlist-versions"
    status = "Enabled"
    filter {
      prefix = "wordlist/"
    }
    noncurrent_version_expiration {
      noncurrent_days           = 1
      newer_noncurrent_versions = 30
    }
  }

  # The builder's clue index is rebuilt from the puzzles, so its old copies
  # aren't worth keeping.
  rule {
    id     = "index-versions"
    status = "Enabled"
    filter {
      prefix = "index/"
    }
    noncurrent_version_expiration {
      noncurrent_days = 1
    }
  }

  # Overwritten or removed puzzles can be recovered for 30 days.
  rule {
    id     = "puzzle-versions"
    status = "Enabled"
    filter {
      prefix = "crosswords/"
    }
    noncurrent_version_expiration {
      noncurrent_days = 30
    }
    expiration {
      expired_object_delete_marker = true
    }
  }
}

resource "aws_s3_bucket_public_access_block" "queue" {
  bucket                  = aws_s3_bucket.queue.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# The site and published puzzles. Private: only CloudFront reads it (OAC).
resource "aws_s3_bucket" "site" {
  bucket = var.domain
}

resource "aws_s3_bucket_public_access_block" "site" {
  bucket                  = aws_s3_bucket.site.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

data "aws_iam_policy_document" "site" {
  statement {
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.site.arn}/*"]

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.site.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "site" {
  bucket = aws_s3_bucket.site.id
  policy = data.aws_iam_policy_document.site.json

  depends_on = [aws_s3_bucket_public_access_block.site]
}

resource "aws_s3_object" "dist" {
  for_each = toset([
    for file in fileset("../dist/", "**") : file if !startswith(file, "crosswords")
  ])
  key          = each.value
  bucket       = aws_s3_bucket.site.id
  source       = "../dist/${each.value}"
  etag         = filemd5("../dist/${each.value}")
  content_type = lookup(local.mime_types, regex("[^.]+$", each.value), "application/octet-stream")
}

# The old xword.sg buckets leave Terraform but are not deleted here: delete
# them by hand once the new site is checked.
removed {
  from = aws_s3_bucket.www_xword_sg
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_s3_bucket.queue_xword_sg
  lifecycle {
    destroy = false
  }
}

# --- CloudFront --------------------------------------------------------------

resource "aws_cloudfront_origin_access_control" "site" {
  name                              = var.domain
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# Serves /builder/ from builder/index.html (functions/pages.js).
resource "aws_cloudfront_function" "pages" {
  name    = "xword-pages"
  runtime = "cloudfront-js-2.0"
  comment = "Map /builder to its index.html"
  publish = true
  code    = file("${path.module}/functions/pages.js")
}

# One distribution for the site (it used to be two: www and apex).
resource "aws_cloudfront_distribution" "site" {
  origin {
    domain_name              = aws_s3_bucket.site.bucket_regional_domain_name
    origin_id                = "site"
    origin_access_control_id = aws_cloudfront_origin_access_control.site.id
  }

  origin {
    domain_name              = trimsuffix(trimprefix(aws_lambda_function_url.builder.function_url, "https://"), "/")
    origin_id                = "builder"
    origin_access_control_id = aws_cloudfront_origin_access_control.builder.id

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  origin {
    domain_name              = trimsuffix(trimprefix(aws_lambda_function_url.saves.function_url, "https://"), "/")
    origin_id                = "saves"
    origin_access_control_id = aws_cloudfront_origin_access_control.saves.id

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  origin {
    domain_name              = trimsuffix(trimprefix(aws_lambda_function_url.feedback.function_url, "https://"), "/")
    origin_id                = "feedback"
    origin_access_control_id = aws_cloudfront_origin_access_control.saves.id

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

  aliases = [var.domain]

  default_cache_behavior {
    cache_policy_id = "658327ea-f89d-4fab-a63d-7e88639e58f6" # CachingOptimized
    # gzip or Brotli for text, e.g. the builder's 4 MB public word list
    compress               = true
    cached_methods         = ["GET", "HEAD"]
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    viewer_protocol_policy = "redirect-to-https"
    target_origin_id       = "site"

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.pages.arn
    }
  }

  # Before /api/*: CloudFront uses the first pattern that matches.
  ordered_cache_behavior {
    path_pattern             = "/api/builder/*"
    target_origin_id         = "builder"
    viewer_protocol_policy   = "https-only"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad" # CachingDisabled
    origin_request_policy_id = "b689b0a8-53d0-40ab-baf2-68738e2966ac" # AllViewerExceptHostHeader
  }

  # Before /api/*, which would send it to the saves function.
  ordered_cache_behavior {
    path_pattern             = "/api/feedback/*"
    target_origin_id         = "feedback"
    viewer_protocol_policy   = "https-only"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad" # CachingDisabled
    origin_request_policy_id = "b689b0a8-53d0-40ab-baf2-68738e2966ac" # AllViewerExceptHostHeader

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.viewer_address.arn
    }
  }

  ordered_cache_behavior {
    path_pattern             = "/api/*"
    target_origin_id         = "saves"
    viewer_protocol_policy   = "https-only"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad" # CachingDisabled
    origin_request_policy_id = "b689b0a8-53d0-40ab-baf2-68738e2966ac" # AllViewerExceptHostHeader
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.cert.certificate_arn
    minimum_protocol_version = "TLSv1.2_2021"
    ssl_support_method       = "sni-only"
  }

  restrictions {
    geo_restriction {
      locations        = []
      restriction_type = "none"
    }
  }
}

resource "aws_route53_record" "site" {
  for_each = toset(["A", "AAAA"])

  zone_id = aws_route53_zone.xword.zone_id
  name    = var.domain
  type    = each.value

  alias {
    evaluate_target_health = false
    name                   = aws_cloudfront_distribution.site.domain_name
    zone_id                = aws_cloudfront_distribution.site.hosted_zone_id
  }
}
