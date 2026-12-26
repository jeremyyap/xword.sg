# --- GitHub Actions ----------------------------------------------------------
# .github/workflows/deploy.yml signs in to AWS with GitHub's OIDC tokens, so
# no AWS keys are stored in GitHub. Two roles:
#   - plan: read-only, for any workflow run in this repo (pull requests and
#     pushes to main), so the plan can be reviewed before anything changes.
#   - deploy: can change everything this Terraform manages, but only for jobs
#     in the "production" environment, which waits for Jeremy's approval.

locals {
  # The repository allowed to deploy, as GitHub's tokens name it. Renaming
  # xword.sg to xword-sg also moves it to GitHub's newer format, which adds the
  # owner's and the repository's IDs. Both are accepted so that deploys keep
  # working through the rename; drop the first one afterwards.
  github_subjects = [
    "repo:jeremyyap/xword.sg",
    "repo:jeremyyap@4056819/xword-sg@695577588",
  ]

  state_bucket = "terraform.jeremyy.dev"
  state_key    = "xword/terraform.tfstate"
}

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

data "aws_iam_policy_document" "github_plan_trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    # Pull requests from forks get no OIDC token, so this is runs started by
    # people who can push to the repo.
    condition {
      test     = "StringLike"
      variable = "token.actions.githubusercontent.com:sub"
      values = flatten([
        for repo in local.github_subjects :
        ["${repo}:pull_request", "${repo}:ref:refs/heads/main"]
      ])
    }
  }
}

resource "aws_iam_role" "github_plan" {
  name                 = "xword_github_plan"
  assume_role_policy   = data.aws_iam_policy_document.github_plan_trust.json
  max_session_duration = 3600
}

resource "aws_iam_role_policy_attachment" "github_plan_read" {
  role       = aws_iam_role.github_plan.name
  policy_arn = "arn:aws:iam::aws:policy/ReadOnlyAccess"
}

# Planning takes the state lock, a .tflock object beside the state.
resource "aws_iam_role_policy" "github_plan_lock" {
  name = "xword_github_plan_lock"
  role = aws_iam_role.github_plan.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["s3:PutObject", "s3:DeleteObject"]
      Resource = "arn:aws:s3:::${local.state_bucket}/${local.state_key}.tflock"
    }]
  })
}

data "aws_iam_policy_document" "github_deploy_trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = [for repo in local.github_subjects : "${repo}:environment:production"]
    }
  }
}

resource "aws_iam_role" "github_deploy" {
  name                 = "xword_github_deploy"
  assume_role_policy   = data.aws_iam_policy_document.github_deploy_trust.json
  max_session_duration = 3600
}

# Terraform here creates IAM roles and policies, so the deploy role is
# effectively an administrator either way; the protection is who can assume
# it (approved production jobs from this repo only).
resource "aws_iam_role_policy_attachment" "github_deploy_admin" {
  role       = aws_iam_role.github_deploy.name
  policy_arn = "arn:aws:iam::aws:policy/AdministratorAccess"
}

output "github_plan_role_arn" {
  value = aws_iam_role.github_plan.arn
}

output "github_deploy_role_arn" {
  value = aws_iam_role.github_deploy.arn
}

output "distribution_id" {
  description = "For the CloudFront invalidation after each deploy."
  value       = aws_cloudfront_distribution.site.id
}
