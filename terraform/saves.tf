# Saves API: one Lambda behind the site's CloudFront distribution at /api/*.
# The function URL only accepts requests signed by CloudFront (OAC), and the
# function checks the Auth0 token itself.

data "archive_file" "lambda_saves" {
  type        = "zip"
  source_dir  = "${path.module}/../lambda_saves"
  output_path = "${path.module}/lambda_saves.zip"
}

resource "aws_iam_role" "saves" {
  name = "xword_saves"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "saves_dynamodb" {
  name = "xword_saves_dynamodb"
  role = aws_iam_role.saves.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["dynamodb:GetItem", "dynamodb:PutItem"]
      Resource = aws_dynamodb_table.xword_sg_data.arn
    }]
  })
}

resource "aws_iam_role_policy_attachment" "saves_logs" {
  role       = aws_iam_role.saves.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_cloudwatch_log_group" "saves" {
  name              = "/aws/lambda/xword_saves"
  retention_in_days = 14
}

resource "aws_lambda_function" "saves" {
  function_name    = "xword_saves"
  filename         = data.archive_file.lambda_saves.output_path
  source_code_hash = data.archive_file.lambda_saves.output_base64sha256
  role             = aws_iam_role.saves.arn
  handler          = "index.handler"
  runtime          = "nodejs26.x"
  memory_size      = 128
  timeout          = 10

  # Caps the cost of a flood of requests; normal use needs one or two.
  reserved_concurrent_executions = 5

  environment {
    variables = {
      TABLE_NAME   = aws_dynamodb_table.xword_sg_data.name
      AUDIENCE     = auth0_resource_server.api_xword_sg.identifier
      JWKS_URI     = "https://dev-wzadxrbi8nvn8iuk.us.auth0.com/.well-known/jwks.json"
      TOKEN_ISSUER = "https://dev-wzadxrbi8nvn8iuk.us.auth0.com/"
    }
  }

  depends_on = [aws_cloudwatch_log_group.saves]
}

resource "aws_lambda_function_url" "saves" {
  function_name      = aws_lambda_function.saves.function_name
  authorization_type = "AWS_IAM"
}

resource "aws_cloudfront_origin_access_control" "saves" {
  name                              = "xword-saves"
  origin_access_control_origin_type = "lambda"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# CloudFront needs both permissions to call a function URL.
resource "aws_lambda_permission" "saves_cloudfront_url" {
  statement_id           = "AllowCloudFrontInvokeFunctionUrl"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.saves.function_name
  principal              = "cloudfront.amazonaws.com"
  source_arn             = aws_cloudfront_distribution.site.arn
  function_url_auth_type = "AWS_IAM"
}

resource "aws_lambda_permission" "saves_cloudfront_invoke" {
  statement_id             = "AllowCloudFrontInvokeFunction"
  action                   = "lambda:InvokeFunction"
  function_name            = aws_lambda_function.saves.function_name
  principal                = "cloudfront.amazonaws.com"
  source_arn               = aws_cloudfront_distribution.site.arn
  invoked_via_function_url = true
}
