variable "aws_region" {
  description = "AWS region for this deployment."
  type        = string
  default     = "ap-southeast-1"
}

variable "app_allowed_cidr" {
  description = "Public IPv4 address of the operator in /32 notation, allowed to access the Ledger web port."
  type        = string

  validation {
    condition     = can(cidrnetmask(var.app_allowed_cidr)) && endswith(var.app_allowed_cidr, "/32")
    error_message = "Set app_allowed_cidr to a single public IPv4 address in /32 notation."
  }
}

variable "ubuntu_ami_id" {
  description = "Optional Ubuntu 24.04 LTS amd64 AMI ID in the selected region. Null resolves Canonical's current AMI."
  type        = string
  default     = null
}

