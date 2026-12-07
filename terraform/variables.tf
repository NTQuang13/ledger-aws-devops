variable "aws_region" {
  description = "AWS region for this deployment."
  type        = string
  default     = "ap-southeast-1"
}

variable "app_allowed_cidr" {
  description = "Operator IPv4 in /32 notation, allowed to access SSH on all servers and the Ledger web port on App."
  type        = string

  validation {
    condition     = can(cidrnetmask(var.app_allowed_cidr)) && endswith(var.app_allowed_cidr, "/32")
    error_message = "Set app_allowed_cidr to a single public IPv4 address in /32 notation."
  }
}

variable "ssh_public_key_path" {
  description = "Path to the operator's OpenSSH public key file."
  type        = string
  default     = "~/.ssh/ledger-devops.pub"
}

variable "github_webhook_ipv4_cidrs" {
  description = "GitHub webhook IPv4 CIDRs from the hooks field of https://api.github.com/meta."
  type        = set(string)
  default     = []

  validation {
    condition = alltrue([
      for cidr in var.github_webhook_ipv4_cidrs : can(cidrnetmask(cidr)) && !endswith(cidr, "/0")
    ])
    error_message = "Use GitHub's webhook IPv4 CIDRs. The webhook cannot be open to all IPv4 addresses."
  }
}

variable "ubuntu_ami_id" {
  description = "Optional Ubuntu 24.04 LTS amd64 AMI ID in the selected region. Null resolves Canonical's current AMI."
  type        = string
  default     = null
}

