data "aws_ssm_parameter" "ubuntu" {
  count = var.ubuntu_ami_id == null ? 1 : 0
  name  = "/aws/service/canonical/ubuntu/server/noble/stable/current/amd64/hvm/ebs-gp3/ami-id"
}

locals {
  ubuntu_ami_id = var.ubuntu_ami_id != null ? var.ubuntu_ami_id : data.aws_ssm_parameter.ubuntu[0].insecure_value

  servers = {
    app = {
      subnet_id      = aws_subnet.public.id
      public_ip      = true
      instance_type  = "t3.small"
      root_volume_gb = 25
    }
    jenkins = {
      subnet_id      = aws_subnet.private.id
      public_ip      = false
      instance_type  = "c7i-flex.large"
      root_volume_gb = 50
    }
    monitoring = {
      subnet_id      = aws_subnet.private.id
      public_ip      = false
      instance_type  = "t3.small"
      root_volume_gb = 25
    }
  }
}

data "aws_partition" "current" {}

resource "aws_iam_role" "ssm" {
  name = "${local.project_name}-ec2-ssm"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "ec2.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.ssm.name
  policy_arn = "arn:${data.aws_partition.current.partition}:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_instance_profile" "ssm" {
  name = "${local.project_name}-ec2-ssm"
  role = aws_iam_role.ssm.name
}

resource "aws_instance" "this" {
  for_each = local.servers

  ami                         = local.ubuntu_ami_id
  instance_type               = each.value.instance_type
  subnet_id                   = each.value.subnet_id
  vpc_security_group_ids      = [aws_security_group.server[each.key].id]
  associate_public_ip_address = each.value.public_ip
  iam_instance_profile        = aws_iam_instance_profile.ssm.name

  root_block_device {
    volume_type           = "gp3"
    volume_size           = each.value.root_volume_gb
    encrypted             = true
    delete_on_termination = true
  }

  metadata_options {
    http_endpoint = "enabled"
    http_tokens   = "required"
  }

  tags = {
    Name = "${local.project_name}-${each.key}"
    Role = each.key
  }
  depends_on = [
    aws_iam_role_policy_attachment.ssm,
    aws_route_table_association.public,
    aws_route_table_association.private,
  ]
}
