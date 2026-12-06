data "aws_ssm_parameter" "ubuntu" {
  count = var.ubuntu_ami_id == null ? 1 : 0
  name  = "/aws/service/canonical/ubuntu/server/noble/stable/current/amd64/hvm/ebs-gp3/ami-id"
}

locals {
  ubuntu_ami_id  = var.ubuntu_ami_id != null ? var.ubuntu_ami_id : data.aws_ssm_parameter.ubuntu[0].insecure_value
  ssh_public_key = trimspace(file(pathexpand(var.ssh_public_key_path)))

  servers = {
    app = {
      instance_type  = "t3.small"
      root_volume_gb = 25
    }
    jenkins = {
      instance_type  = "c7i-flex.large"
      root_volume_gb = 50
    }
    monitoring = {
      instance_type  = "t3.small"
      root_volume_gb = 25
    }
  }
}

resource "aws_key_pair" "operator" {
  key_name_prefix = "${local.project_name}-ssh-"
  public_key      = local.ssh_public_key

  lifecycle {
    precondition {
      condition     = can(regex("^ssh-(ed25519|rsa) [A-Za-z0-9+/]+=*([ \t][^\r\n]*)?$", local.ssh_public_key))
      error_message = "Point ssh_public_key_path to an OpenSSH Ed25519 or RSA public key file."
    }
  }
}

resource "aws_instance" "this" {
  for_each = local.servers

  ami                         = local.ubuntu_ami_id
  instance_type               = each.value.instance_type
  subnet_id                   = aws_subnet.public.id
  vpc_security_group_ids      = [aws_security_group.server[each.key].id]
  associate_public_ip_address = true
  key_name                    = aws_key_pair.operator.key_name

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
  depends_on = [aws_route_table_association.public]
}
