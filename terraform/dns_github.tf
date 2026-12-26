# --- DNS repo's GitHub Actions ------------------------------------------------
# jeremyyap.github.io manages the DNS records for jeremyy.dev, with its state
# in the same bucket as this repo's. Its .github/workflows/terraform.yml signs
# in with these roles, which can only reach that state:
#   - plan: reads it, for any workflow run in that repo.
#   - apply: also writes it, but only for jobs in that repo's "production"
#     environment, which waits for Jeremy's approval.
# They live here because the GitHub sign-in they rely on does (github.tf).

locals {
  dns_repo      = "jeremyyap/jeremyyap.github.io"
  dns_state_arn = "arn:aws:s3:::${local.state_bucket}/jeremyy-dev-dns/terraform.tfstate"

  dns_roles = {
    plan = {
      subjects = [
        "repo:${local.dns_repo}:pull_request",
        "repo:${local.dns_repo}:ref:refs/heads/main",
      ]
      state_actions = ["s3:GetObject"]
    }
    apply = {
      subjects      = ["repo:${local.dns_repo}:environment:production"]
      state_actions = ["s3:GetObject", "s3:PutObject"]
    }
  }
}

resource "aws_iam_role" "dns_github" {
  for_each = local.dns_roles

  name                 = "jeremyy_dns_github_${each.key}"
  max_session_duration = 3600
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = each.value.subjects
        }
      }
    }]
  })
}

resource "aws_iam_role_policy" "dns_github_state" {
  for_each = local.dns_roles

  name = "dns_state"
  role = aws_iam_role.dns_github[each.key].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = "s3:ListBucket"
        Resource = "arn:aws:s3:::${local.state_bucket}"
      },
      {
        Effect   = "Allow"
        Action   = each.value.state_actions
        Resource = local.dns_state_arn
      },
      {
        # The state lock, a .tflock object beside the state.
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = "${local.dns_state_arn}.tflock"
      },
    ]
  })
}
