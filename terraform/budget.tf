# Emails when the AWS account's monthly bill goes past $1, actual or
# forecast. Set TF_VAR_ALERT_EMAIL in .env (kept out of this public repo);
# without it no budget is created.

variable "ALERT_EMAIL" {
  description = "Where to send alerts, such as the budget. Empty means none."
  type        = string
  default     = ""
  sensitive   = true
}

resource "aws_budgets_budget" "monthly" {
  count = nonsensitive(var.ALERT_EMAIL == "") ? 0 : 1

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
    subscriber_email_addresses = [var.ALERT_EMAIL]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.ALERT_EMAIL]
  }
}
