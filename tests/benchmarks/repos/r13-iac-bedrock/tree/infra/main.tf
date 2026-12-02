terraform {
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
}

resource "aws_bedrockagent_agent" "itinerary" {
  agent_name              = "itinerary-assistant"
  agent_resource_role_arn = aws_iam_role.agent.arn
  foundation_model        = "anthropic.claude-sonnet-4-5-v1:0"
  instruction             = "You help travellers plan trips. Never book or pay without the traveller confirming."
}

resource "aws_sagemaker_endpoint" "hotel_ranker" {
  name                 = "hotel-ranker"
  endpoint_config_name = aws_sagemaker_endpoint_configuration.hotel_ranker.name
}

resource "aws_cloudwatch_log_group" "agent" {
  name              = "/gannet/itinerary-agent"
  retention_in_days = 180
}
