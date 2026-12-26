# --- Cryptic SG's GitHub Actions ----------------------------------------------
# The clue site is moving to jeremyyap/cryptic-sg, whose deploy workflow signs
# in with these roles. They work like this repo's own (github.tf): plan can only
# read, and deploy needs Jeremy's approval in that repo. They live here because
# the GitHub sign-in they rely on does.

locals {
  # GitHub names repositories made since July 2026 with their IDs.
  cryptic_subject = "repo:jeremyyap@4056819/cryptic-sg@1512531162"

  cryptic_github_roles = {
    plan = {
      subjects = [
        "${local.cryptic_subject}:pull_request",
        "${local.cryptic_subject}:ref:refs/heads/main",
      ]
      policy = "ReadOnlyAccess"
    }
    deploy = {
      subjects = ["${local.cryptic_subject}:environment:production"]
      policy   = "AdministratorAccess"
    }
  }
}

resource "aws_iam_role" "cryptic_github" {
  for_each = local.cryptic_github_roles

  name                 = "cryptic_github_${each.key}"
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

resource "aws_iam_role_policy_attachment" "cryptic_github" {
  for_each = local.cryptic_github_roles

  role       = aws_iam_role.cryptic_github[each.key].name
  policy_arn = "arn:aws:iam::aws:policy/${each.value.policy}"
}

# Planning takes the state lock, a .tflock object beside the state.
resource "aws_iam_role_policy" "cryptic_github_plan_lock" {
  name = "cryptic_github_plan_lock"
  role = aws_iam_role.cryptic_github["plan"].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["s3:PutObject", "s3:DeleteObject"]
      Resource = "arn:aws:s3:::${local.state_bucket}/cryptic/terraform.tfstate.tflock"
    }]
  })
}
