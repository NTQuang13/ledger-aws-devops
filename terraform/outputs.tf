output "vpc_id" {
  description = "ID of the Ledger VPC."
  value       = aws_vpc.this.id
}

output "subnet_ids" {
  description = "Subnet IDs by network type."
  value       = { public = aws_subnet.public.id }
}

output "instance_ids" {
  description = "Instance IDs by role for EC2 status checks and inventory."
  value       = { for role, instance in aws_instance.this : role => instance.id }
}

output "private_ips" {
  description = "Private IPv4 addresses by role for Ansible, Jenkins and Prometheus."
  value       = { for role, instance in aws_instance.this : role => instance.private_ip }
}

output "public_ips" {
  description = "Public IPv4 addresses by role for SSH."
  value       = { for role, instance in aws_instance.this : role => instance.public_ip }
}

output "app_public_ip" {
  description = "Public IPv4 address of the App instance."
  value       = aws_instance.this["app"].public_ip
}

output "app_url" {
  description = "Ledger URL once the Compose stack is deployed on the App instance."
  value       = "http://${aws_instance.this["app"].public_ip}:${local.app_web_port}"
}

output "ubuntu_ami_id" {
  description = "AMI ID used by the three Ubuntu instances."
  value       = local.ubuntu_ami_id
}
