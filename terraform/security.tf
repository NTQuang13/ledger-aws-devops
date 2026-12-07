locals {
  app_web_port         = 8080
  jenkins_webhook_port = 8080
}

resource "aws_security_group" "server" {
  for_each = toset(keys(local.servers))

  name        = "${local.project_name}-${each.key}"
  description = "Network access for the ${each.key} server"
  vpc_id      = aws_vpc.this.id
  tags        = { Name = "${local.project_name}-${each.key}" }
}

resource "aws_vpc_security_group_egress_rule" "outbound" {
  for_each = toset(keys(local.servers))

  security_group_id = aws_security_group.server[each.key].id
  description       = "Outbound IPv4 for updates, registries and internal traffic"
  ip_protocol       = "-1"
  cidr_ipv4         = "0.0.0.0/0"
}

resource "aws_vpc_security_group_ingress_rule" "app_ssh" {
  security_group_id = aws_security_group.server["app"].id
  description       = "SSH from the operator to App"
  ip_protocol       = "tcp"
  from_port         = 22
  to_port           = 22
  cidr_ipv4         = var.app_allowed_cidr
}

resource "aws_vpc_security_group_ingress_rule" "ssh" {
  for_each = toset(["jenkins", "monitoring"])

  security_group_id = aws_security_group.server[each.key].id
  description       = "SSH from the operator"
  ip_protocol       = "tcp"
  from_port         = 22
  to_port           = 22
  cidr_ipv4         = var.app_allowed_cidr
}

resource "aws_vpc_security_group_ingress_rule" "app_web" {
  security_group_id = aws_security_group.server["app"].id
  description       = "Ledger web access from the operator"
  ip_protocol       = "tcp"
  from_port         = local.app_web_port
  to_port           = local.app_web_port
  cidr_ipv4         = var.app_allowed_cidr
}

resource "aws_vpc_security_group_ingress_rule" "app_ssh_from_jenkins" {
  security_group_id            = aws_security_group.server["app"].id
  referenced_security_group_id = aws_security_group.server["jenkins"].id
  description                  = "Ledger deployments from Jenkins"
  ip_protocol                  = "tcp"
  from_port                    = 22
  to_port                      = 22
}

resource "aws_vpc_security_group_ingress_rule" "jenkins_webhook" {
  for_each = var.github_webhook_ipv4_cidrs

  security_group_id = aws_security_group.server["jenkins"].id
  description       = "GitHub webhook deliveries"
  ip_protocol       = "tcp"
  from_port         = local.jenkins_webhook_port
  to_port           = local.jenkins_webhook_port
  cidr_ipv4         = each.value
}

resource "aws_vpc_security_group_ingress_rule" "app_health" {
  security_group_id            = aws_security_group.server["app"].id
  referenced_security_group_id = aws_security_group.server["monitoring"].id
  description                  = "Ledger HTTP health checks from monitoring"
  ip_protocol                  = "tcp"
  from_port                    = local.app_web_port
  to_port                      = local.app_web_port
}

resource "aws_vpc_security_group_ingress_rule" "node_exporter" {
  for_each = toset(keys(local.servers))

  security_group_id            = aws_security_group.server[each.key].id
  referenced_security_group_id = aws_security_group.server["monitoring"].id
  description                  = "Node Exporter scrapes from monitoring"
  ip_protocol                  = "tcp"
  from_port                    = 9100
  to_port                      = 9100
}

resource "aws_vpc_security_group_ingress_rule" "cadvisor" {
  security_group_id            = aws_security_group.server["app"].id
  referenced_security_group_id = aws_security_group.server["monitoring"].id
  description                  = "Container metrics from monitoring"
  ip_protocol                  = "tcp"
  from_port                    = 8082
  to_port                      = 8082
}
