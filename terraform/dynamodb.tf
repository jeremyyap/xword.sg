resource "aws_dynamodb_table" "xword_sg_data" {
  name = "xword_sg_data"
  # 25 read and 25 write units is DynamoDB's always-free allowance (per
  # account and region, provisioned mode only). With saves every ~30 s per
  # player that's room for roughly 750 players saving at the same moment;
  # the app retries a throttled save and keeps a local copy meanwhile.
  billing_mode   = "PROVISIONED"
  read_capacity  = 25
  write_capacity = 25
  hash_key       = "userId"
  range_key      = "date"

  attribute {
    name = "userId"
    type = "S"
  }

  attribute {
    name = "date"
    type = "S"
  }
}
