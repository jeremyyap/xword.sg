# --- Feedback --------------------------------------------------------------------
# What players thought of each puzzle. Anyone can send it to /api/feedback/DATE,
# but only the builder API can read it.

resource "aws_dynamodb_table" "feedback" {
  name                        = "xword_feedback"
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "date"
  range_key                   = "id"
  deletion_protection_enabled = true

  attribute {
    name = "date"
    type = "S"
  }

  attribute {
    name = "id"
    type = "S"
  }

  # Only the counts of each network's new answers have this.
  ttl {
    attribute_name = "expires"
    enabled        = true
  }

  # Caps the cost of a flood of requests. The page tries again when it's busy.
  on_demand_throughput {
    max_read_request_units  = 200
    max_write_request_units = 5
  }
}

# Scrambles the addresses in those counts.
resource "terraform_data" "feedback_limit_key" {
  input = uuid()

  lifecycle {
    ignore_changes = [input]
  }
}

resource "aws_iam_role" "feedback" {
  name = "xword_feedback"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "feedback" {
  name = "xword_feedback_table"
  role = aws_iam_role.feedback.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      # It's public, so it can't read anyone's feedback.
      Effect   = "Allow"
      Action   = ["dynamodb:PutItem", "dynamodb:UpdateItem"]
      Resource = aws_dynamodb_table.feedback.arn
    }]
  })
}

resource "aws_iam_role_policy_attachment" "feedback_logs" {
  role       = aws_iam_role.feedback.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_cloudwatch_log_group" "feedback" {
  name              = "/aws/lambda/xword_feedback"
  retention_in_days = 14
}

resource "aws_lambda_function" "feedback" {
  function_name    = "xword_feedback"
  filename         = data.archive_file.lambda_saves.output_path
  source_code_hash = data.archive_file.lambda_saves.output_base64sha256
  role             = aws_iam_role.feedback.arn
  handler          = "feedback.handler"
  runtime          = "nodejs26.x"
  memory_size      = 128
  timeout          = 10

  # Caps the cost of a flood of requests.
  reserved_concurrent_executions = 2

  environment {
    variables = {
      FEEDBACK_TABLE     = aws_dynamodb_table.feedback.name
      FEEDBACK_LIMIT_KEY = sensitive(terraform_data.feedback_limit_key.output)
    }
  }

  depends_on = [aws_cloudwatch_log_group.feedback]
}

resource "aws_lambda_function_url" "feedback" {
  function_name      = aws_lambda_function.feedback.function_name
  authorization_type = "AWS_IAM"
}

resource "aws_lambda_permission" "feedback_url" {
  statement_id           = "AllowCloudFrontInvokeFunctionUrl"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.feedback.function_name
  principal              = "cloudfront.amazonaws.com"
  source_arn             = aws_cloudfront_distribution.site.arn
  function_url_auth_type = "AWS_IAM"
}

resource "aws_lambda_permission" "feedback_invoke" {
  statement_id             = "AllowCloudFrontInvokeFunction"
  action                   = "lambda:InvokeFunction"
  function_name            = aws_lambda_function.feedback.function_name
  principal                = "cloudfront.amazonaws.com"
  source_arn               = aws_cloudfront_distribution.site.arn
  invoked_via_function_url = true
}

resource "aws_cloudfront_function" "viewer_address" {
  name    = "xword-viewer-address"
  runtime = "cloudfront-js-2.0"
  comment = "Tell the feedback function the visitor's address"
  publish = true
  code    = file("${path.module}/functions/viewer-address.js")
}

# The builder API reads feedback, and removes spam.
resource "aws_iam_role_policy" "builder_feedback" {
  name = "xword_builder_feedback"
  role = aws_iam_role.builder.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["dynamodb:Query", "dynamodb:DeleteItem"]
      Resource = aws_dynamodb_table.feedback.arn
    }]
  })
}
