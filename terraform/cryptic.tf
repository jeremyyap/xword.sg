# --- Cryptic SG has moved -------------------------------------------------------
# The clue site is in jeremyyap/cryptic-sg now, and that repo's Terraform takes
# over its live pieces. Here they're only forgotten: destroy = false leaves them
# running. Delete this file once cryptic-sg has imported them.

removed {
  from = aws_acm_certificate.cryptic
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_acm_certificate_validation.cryptic
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_s3_bucket.cryptic
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_s3_bucket_public_access_block.cryptic
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_s3_bucket_policy.cryptic
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_s3_object.cryptic_dist
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_cloudfront_origin_access_control.cryptic
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_cloudfront_function.cryptic_pages
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_cloudfront_distribution.cryptic
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_iam_role.cryptic
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_iam_role_policy.cryptic
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_iam_role_policy_attachment.cryptic_logs
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_cloudwatch_log_group.cryptic
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_lambda_function.cryptic_editor
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_lambda_function_url.cryptic_editor
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_cloudfront_origin_access_control.cryptic_editor
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_lambda_permission.cryptic_editor_url
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_lambda_permission.cryptic_editor_invoke
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_iam_role.cryptic_page
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_iam_role_policy.cryptic_page
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_iam_role_policy_attachment.cryptic_page_logs
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_cloudwatch_log_group.cryptic_page
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_lambda_function.cryptic_page
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_lambda_function_url.cryptic_page
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_lambda_permission.cryptic_page_url
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_lambda_permission.cryptic_page_invoke
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_lambda_function.cryptic_publish
  lifecycle {
    destroy = false
  }
}
