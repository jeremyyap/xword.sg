# Emails when the AWS account's monthly bill goes past $1, actual or
# forecast. Set TF_VAR_budget_email in .env (kept out of this public repo);
# without it no budget is created.

variable "budget_email" {
  description = "Where to send budget alerts. Empty means no budget."
  type        = string
  default     = ""
  sensitive   = true
}

resource "aws_budgets_budget" "monthly" {
  count = nonsensitive(var.budget_email == "") ? 0 : 1

  name         = "monthly-account-cost"
  budget_type  = "COST"
  limit_amount = "1"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.budget_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.budget_email]
  }
}
