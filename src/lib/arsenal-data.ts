/**
 * AUTO-GENERATED — do not edit by hand.
 * Source: scripts/arsenal/cyber_arsenal_pack.py (105 tools)
 *       + scripts/arsenal/aiml_arsenal_pack.py (56 tools)
 * Regenerate: node scripts/arsenal/generate-catalog.mjs
 */

export interface ArsenalToolMeta {
  name: string;
  description: string;
  category: 'cyber' | 'aiml';
  group: string;
  parameters: Record<string, unknown>;
}

export const ARSENAL_TOOLS: ArsenalToolMeta[] = [
  {
    "name": "robots_txt_audit",
    "description": "Audit robots.txt for sensitive admin/backup path disclosures.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "security_txt_audit",
    "description": "Verify RFC 9116 security.txt disclosure contacts, Expiry, and PGP key fields.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "openapi_schema_audit",
    "description": "Audit OpenAPI/Swagger schema for missing securitySchemes or insecure HTTP servers.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "graphql_introspection_audit",
    "description": "Audit GraphQL config for production introspection and unbounded depth risks.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "cors_policy_audit",
    "description": "Audit CORS policy config for wildcard origins with credentials.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "host_header_guard_audit",
    "description": "Audit allowed-hosts and Host header trust settings.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "cache_control_security_audit",
    "description": "Check HTTP Cache-Control headers for private/no-store protections on auth routes.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "csp_directive_analyzer",
    "description": "Analyze Content-Security-Policy header for unsafe-inline/eval and missing default-src.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "hsts_preload_audit",
    "description": "Verify Strict-Transport-Security max-age >= 1yr, includeSubDomains, and preload.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "referrer_policy_audit",
    "description": "Audit Referrer-Policy header for strict-origin-when-cross-origin or no-referrer.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "permissions_policy_audit",
    "description": "Verify browser Permissions-Policy disables unused camera/mic/geolocation surfaces.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "clickjacking_frame_audit",
    "description": "Verify X-Frame-Options DENY/SAMEORIGIN or CSP frame-ancestors.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "sri_integrity_audit",
    "description": "Check HTML external <script>/<link> tags for Subresource Integrity (integrity=).",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "cookie_flags_audit",
    "description": "Audit Set-Cookie headers/configs for HttpOnly, Secure, and SameSite flags.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "url_ssrf_safety_check",
    "description": "Inspect outbound URL/webhook configs for loopback/link-local metadata targets (169.254.169.254).",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "open_redirect_param_audit",
    "description": "Check redirect handling code/config for unvalidated next/redirect URL parameters.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "dns_spf_record_audit",
    "description": "Validate DNS SPF TXT record for +all permissive spoofing or excessive lookups.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "dns_dmarc_policy_audit",
    "description": "Validate DMARC TXT record enforces p=quarantine/reject and rua reporting.",
    "category": "cyber",
    "group": "Recon & Attack Surface",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "api_rate_limit_audit",
    "description": "Audit API gateway/route definitions for missing rate limiting middleware.",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "api_mass_assignment_scan",
    "description": "Check model/ORM schemas for unrestricted dict unpacking into DB updates.",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "graphql_depth_limit_audit",
    "description": "Check GraphQL server settings for max query depth & complexity caps.",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "oauth_pkce_flow_audit",
    "description": "Verify OAuth2 client setup uses PKCE S256 and state parameter verification.",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "websocket_origin_audit",
    "description": "Audit WebSocket handlers for Origin validation to prevent CSWSH.",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "android_manifest_sec_scan",
    "description": "Audit AndroidManifest.xml for allowBackup, cleartextTraffic, debuggable, and exported components.",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "webview_bridge_audit",
    "description": "Inspect mobile WebView configurations for addJavascriptInterface & universal file access.",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "ios_ats_plist_audit",
    "description": "Check iOS Info.plist App Transport Security (NSAllowsArbitraryLoads).",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "dockerfile_hardening_audit",
    "description": "Audit Dockerfile for root execution, latest tags, and piped curl scripts.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "compose_security_audit",
    "description": "Audit docker-compose.yml for privileged mode, host network, or Docker socket mounts.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "k8s_pod_security_audit",
    "description": "Audit Kubernetes Pod specs for runAsNonRoot, readOnlyRootFilesystem, and privilegeEscalation.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "k8s_rbac_privilege_audit",
    "description": "Audit Kubernetes Role/ClusterRole YAML for wildcard verbs or cluster-admin bindings.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "k8s_netpol_audit",
    "description": "Verify Kubernetes NetworkPolicy defines explicit ingress/egress selectors.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "terraform_iam_policy_audit",
    "description": "Audit Terraform/IAM JSON policies for Action:* on Resource:*.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "aws_s3_public_acl_audit",
    "description": "Check S3 configuration/IaC for public-read ACLs or missing BlockPublicAccess.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "aws_sg_ingress_audit",
    "description": "Check security group ingress rules for 0.0.0.0/0 on SSH/RDP/DB ports.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "sshd_config_hardening_audit",
    "description": "Audit OpenSSH sshd_config for PermitRootLogin and PasswordAuthentication.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "nginx_security_config_audit",
    "description": "Audit nginx.conf for server_tokens, TLSv1.0/1.1, and proxy header hygiene.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "apache_hardening_audit",
    "description": "Audit Apache config for ServerSignature, Indexes, and TraceEnable.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "systemd_service_hardening_audit",
    "description": "Audit systemd unit files for ProtectSystem, NoNewPrivileges, and PrivateTmp.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "linux_sysctl_hardening_audit",
    "description": "Check sysctl parameters for ASLR, rp_filter, and syncookies.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "github_actions_sec_audit",
    "description": "Audit GitHub Actions workflows for unpinned tags, write-all permissions, and script injection.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "gitlab_ci_secret_audit",
    "description": "Audit .gitlab-ci.yml for echoed secret variables or unverified curls.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "subnet_segmentation_audit",
    "description": "Review network segmentation design for flat/unisolated trust zones.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "zero_trust_egress_audit",
    "description": "Verify outbound egress controls restrict arbitrary external connections.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "mtls_posture_audit",
    "description": "Check service-to-service TLS config for mutual TLS client verification.",
    "category": "cyber",
    "group": "Cloud, K8s & Network Hardening",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "tls_cipher_suite_policy",
    "description": "Evaluate TLS cipher suites against modern AEAD PFS recommendations (AES-GCM/ChaCha20).",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "rsa_ec_keysize_audit",
    "description": "Check asymmetric key config for RSA < 2048 bits or weak curves.",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "pbkdf2_argon2_param_audit",
    "description": "Verify password hashing KDF strength (Argon2id/scrypt/PBKDF2 iteration floor).",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "jwt_alg_none_verifier",
    "description": "Check JWT validation config/headers for alg=none acceptance or missing algorithms= allowlist.",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "jwt_claim_expiry_audit",
    "description": "Verify JWT enforcement requires exp, iss, and aud claims.",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "saml_xml_hardening_audit",
    "description": "Check SAML parser config for XML signature wrapping / DTD external entity protections.",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "webauthn_fido2_audit",
    "description": "Verify WebAuthn RP ID, origin check, and userVerification posture.",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "session_fixation_audit",
    "description": "Check auth login handler rotates session ID upon privilege escalation or login.",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "mfa_recovery_policy_audit",
    "description": "Evaluate MFA recovery flow for lockout limits & single-use hashed backup codes.",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "yara_rule_syntax_lint",
    "description": "Lint defensive YARA detection rules for rule/strings/condition structure.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "sigma_rule_schema_lint",
    "description": "Lint defensive Sigma SIEM detection YAML for title, logsource, detection, and level.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "llm_prompt_injection_lint",
    "description": "Detect prompt-injection, delimiter-escape, or role-override markers in untrusted text.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "llm_system_prompt_leak_check",
    "description": "Check system prompts for accidentally embedded API keys, internal secrets, or raw passwords.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "llm_rag_poison_heuristic",
    "description": "Scan RAG document chunks for hidden HTML/zero-width directives or covert tool calls.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "llm_tool_excessive_agency_audit",
    "description": "Audit agent tool manifests for unguarded destructive/shell/transfer actions without confirmation.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "llm_output_xss_sqli_sanitizer",
    "description": "Verify model-generated HTML/markdown text for unescaped <script>/onerror event handlers.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "sqli_pattern_sast",
    "description": "Scan workspace source files for dynamic SQL string formatting/concatenation sinks.",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "xss_dom_sink_scan",
    "description": "Scan frontend files for dangerous innerHTML, dangerouslySetInnerHTML, and document.write sinks.",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "cmd_injection_sink_scan",
    "description": "Scan workspace Python/TS files for shell=True, os.system, or execSync string interpolation.",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "path_traversal_sink_scan",
    "description": "Scan file handlers for open/read_file calls missing Path.resolve() containment.",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "xxe_parser_audit",
    "description": "Scan Python XML parsers for stdlib ElementTree/minidom instead of defusedxml.",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "deserialization_safety_scan",
    "description": "Scan Python codebase for unsafe pickle.loads, marshal, or yaml.load without SafeLoader.",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "ssti_template_audit",
    "description": "Scan template code for render_template_string or dynamic Jinja2 Template(user_input).",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "prototype_pollution_scan",
    "description": "Scan JS/TS files for recursive object merge without __proto__ / constructor guards.",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "redos_regex_complexity_scan",
    "description": "Scan regex definitions for nested quantifiers prone to catastrophic backtracking (ReDoS).",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "api_bola_idor_audit",
    "description": "Scan API route files for object-ID lookups lacking ownership/auth guard calls.",
    "category": "cyber",
    "group": "Web, API & Mobile AppSec",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "aws_key_pattern_scan",
    "description": "Scan workspace source files cleanly for AWS AKIA/ASIA access key prefixes.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "private_key_pem_scan",
    "description": "Scan workspace source files cleanly for embedded PEM private key headers.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "db_connstring_secret_scan",
    "description": "Scan workspace configs/code for embedded passwords inside DB connection URIs.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "jwt_hardcoded_secret_scan",
    "description": "Scan codebase for hardcoded HMAC/JWT signing secrets.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "high_entropy_token_scan",
    "description": "Scan codebase for known cloud API key prefixes (sk-, nvapi-, gsk_, ghp_).",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "env_gitignore_hygiene_audit",
    "description": "Verify .gitignore excludes .env, *.key, *.pem, and local database/state artifacts.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "py_unsafe_eval_exec_scan",
    "description": "Scan Python source files for bare eval(), exec(), or compile() usage.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "py_subprocess_shell_scan",
    "description": "Scan Python modules for subprocess calls using shell=True.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "py_pickle_yaml_audit",
    "description": "Scan Python files for pickle/shelve or yaml.unsafe_load usage.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "js_eval_innerhtml_scan",
    "description": "Scan TypeScript/JavaScript source for eval(), new Function(), or innerHTML.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "rust_unsafe_block_audit",
    "description": "Scan Rust workspace crates for unsafe {} blocks requiring manual safety invariants.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "unpinned_dep_version_audit",
    "description": "Inspect requirements/pyproject/package manifests for wildcard or unpinned dependencies.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "container_base_image_audit",
    "description": "Scan Dockerfiles cleanly for unpinned images or root user defaults.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "ci_pinned_action_sha_audit",
    "description": "Scan .github/workflows YAML for third-party Actions not pinned to a full commit SHA.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "weak_hash_usage_scan",
    "description": "Scan Python/TS codebase for MD5/SHA1 cryptographic usage lacking usedforsecurity=False.",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "hardcoded_iv_salt_scan",
    "description": "Scan source files for static initialization vectors (IV) or hardcoded salts.",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "random_csprng_audit",
    "description": "Scan Python files for math/random used near token/key/session generation instead of secrets.",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "sbom_cyclonedx_build",
    "description": "Generate a CycloneDX 1.5 dependency SBOM across Python and JS manifests.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "license_compliance_audit",
    "description": "Audit repository LICENSE and NOTICE compliance artifacts.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "typosquat_pkg_heuristic",
    "description": "Detect edit-distance typosquatting risk across Python/npm dependencies.",
    "category": "cyber",
    "group": "Code, Secrets & Supply Chain",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "cvss_batch_prioritizer",
    "description": "Rank batches of CVSS scores into remediation SLA tiers.",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "epss_kev_triage_estimator",
    "description": "Estimate CVE remediation urgency using CVSS + CISA KEV signals.",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "cwe_root_cause_mapper",
    "description": "Map CWE IDs to engineering root causes and standardized fixes.",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "bounty_scope_validator",
    "description": "Validate target ROE & loopback safety posture before scanning.",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "remediation_sla_planner",
    "description": "Generate severity-based security remediation SLAs.",
    "category": "cyber",
    "group": "Crypto, Tokens, CVE & Triage",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "auth_bruteforce_log_detector",
    "description": "Detect authentication failure bursts and brute-force source IPs in logs.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "web_access_spike_analyzer",
    "description": "Analyze HTTP access logs for 4xx scanner spikes and 5xx faults.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "ioc_defang_extractor",
    "description": "Extract and safely defang IPs, URLs, and hashes from logs/artifacts.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "file_sha256_manifest_verify",
    "description": "Compute deterministic SHA-256 integrity hashes for workspace files.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "mitre_defense_mapper",
    "description": "Map MITRE ATT&CK tactics to defensive D3FEND / mitigation controls.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "dfir_timeline_builder",
    "description": "Normalize forensic events into a sequenced DFIR timeline.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "persistence_cron_service_audit",
    "description": "Audit local service persistence configs for loopback isolation.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "soc2_control_readiness",
    "description": "Map security controls against SOC 2 Trust Services Criteria (CC6/CC7).",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "nist_csf_gap_mapper",
    "description": "Map technical security capabilities across NIST CSF 2.0 functions.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "iso27001_annex_a_mapper",
    "description": "Map technical evidence to ISO/IEC 27001:2022 Annex A controls.",
    "category": "cyber",
    "group": "SOC, DFIR, AI Red-Team & Compliance",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        },
        "path": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "kv_cache_memory_calc",
    "description": "Compute exact KV-cache memory per token and total concurrency VRAM.",
    "category": "aiml",
    "group": "Architecture & Multimodal",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "moe_active_params_calc",
    "description": "Compute total vs active parameters and sparsity ratio for MoE LLMs.",
    "category": "aiml",
    "group": "Architecture & Multimodal",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "rope_context_scaling_plan",
    "description": "Plan RoPE/NTK/YaRN context window extension scaling factors.",
    "category": "aiml",
    "group": "Architecture & Multimodal",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "chinchilla_compute_budget",
    "description": "Estimate Chinchilla compute-optimal tokens and H100 GPU-days.",
    "category": "aiml",
    "group": "Architecture & Multimodal",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "transformer_flops_estimator",
    "description": "Estimate forward TFLOPs for a given model size, token count, and batch.",
    "category": "aiml",
    "group": "Architecture & Multimodal",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "flash_attention_savings_calc",
    "description": "Compare standard quadratic attention memory vs FlashAttention SRAM footprint.",
    "category": "aiml",
    "group": "Architecture & Multimodal",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "vlm_image_token_calc",
    "description": "Calculate visual patch token budget for multimodal image resolutions.",
    "category": "aiml",
    "group": "Architecture & Multimodal",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "ocr_layout_quality_audit",
    "description": "Score extracted OCR layout cleanliness and noise density.",
    "category": "aiml",
    "group": "Architecture & Multimodal",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "audio_vad_chunk_planner",
    "description": "Calculate VAD frame samples, window counts, and PCM bitrate.",
    "category": "aiml",
    "group": "Architecture & Multimodal",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "tts_latency_budget_calc",
    "description": "Estimate Neural TTS real-time factor (RTF) and streaming latency.",
    "category": "aiml",
    "group": "Architecture & Multimodal",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "architecture_config_inspect",
    "description": "Inspect model config.json for GQA ratio, layers, and hidden size.",
    "category": "aiml",
    "group": "Architecture & Multimodal",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "embedding_dim_storage_calc",
    "description": "Estimate vector index and HNSW RAM footprint by dimension and precision.",
    "category": "aiml",
    "group": "Architecture & Multimodal",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "multimodal_frame_budget_calc",
    "description": "Budget video FPS sampling against context-window visual token limits.",
    "category": "aiml",
    "group": "Architecture & Multimodal",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "context_window_allocator",
    "description": "Allocate token budgets cleanly across system prompt, RAG, history, and reply.",
    "category": "aiml",
    "group": "Architecture & Multimodal",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "qlora_rank_vram_calc",
    "description": "Calculate QLoRA adapter trainable parameters and total training VRAM.",
    "category": "aiml",
    "group": "Fine-Tuning, Alignment & Code LLMs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "optimizer_state_vram_calc",
    "description": "Compare FP32 AdamW, 8-bit AdamW, and SGD optimizer memory.",
    "category": "aiml",
    "group": "Fine-Tuning, Alignment & Code LLMs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "grad_accum_batch_planner",
    "description": "Compute effective global batch size and tokens per optimizer step.",
    "category": "aiml",
    "group": "Fine-Tuning, Alignment & Code LLMs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "lora_target_modules_audit",
    "description": "Verify LoRA linear projection module coverage.",
    "category": "aiml",
    "group": "Fine-Tuning, Alignment & Code LLMs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "sft_dataset_turn_audit",
    "description": "Validate SFT chat conversation turn schemas and non-empty roles.",
    "category": "aiml",
    "group": "Fine-Tuning, Alignment & Code LLMs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "dpo_beta_preference_calc",
    "description": "Compute DPO reward margin and sigmoid loss for chosen/rejected logprobs.",
    "category": "aiml",
    "group": "Fine-Tuning, Alignment & Code LLMs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "grpo_group_reward_stats",
    "description": "Compute GRPO group-relative normalized reward advantages.",
    "category": "aiml",
    "group": "Fine-Tuning, Alignment & Code LLMs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "reward_hacking_signal_check",
    "description": "Detect reward-vs-length verbosity skew in alignment datasets.",
    "category": "aiml",
    "group": "Fine-Tuning, Alignment & Code LLMs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "alignment_refusal_calibration",
    "description": "Measure false-refusal rate vs unsafe-request block rate.",
    "category": "aiml",
    "group": "Fine-Tuning, Alignment & Code LLMs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "code_ast_complexity_score",
    "description": "Inspect Python workspace ASTs for functions, branches, and docstrings.",
    "category": "aiml",
    "group": "Fine-Tuning, Alignment & Code LLMs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "code_patch_diff_validator",
    "description": "Validate unified diff hunks and additions/deletions counts.",
    "category": "aiml",
    "group": "Fine-Tuning, Alignment & Code LLMs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "repo_context_packing_score",
    "description": "Pack repository source files cleanly under a token context budget.",
    "category": "aiml",
    "group": "Fine-Tuning, Alignment & Code LLMs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "tool_call_schema_validator",
    "description": "Validate OpenAI JSON-Schema function definitions for agent tool loops.",
    "category": "aiml",
    "group": "Fine-Tuning, Alignment & Code LLMs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "agent_loop_budget_analyzer",
    "description": "Verify bounded agent step limits, timeouts, and worker concurrency.",
    "category": "aiml",
    "group": "Fine-Tuning, Alignment & Code LLMs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "rag_chunk_strategy_planner",
    "description": "Calculate optimal chunk counts and overlap ratios for RAG corpora.",
    "category": "aiml",
    "group": "RAG, Datasets & Knowledge Graphs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "hybrid_rrf_score_calc",
    "description": "Compute Reciprocal Rank Fusion (RRF) across BM25 and vector rankings.",
    "category": "aiml",
    "group": "RAG, Datasets & Knowledge Graphs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "cosine_vector_similarity_calc",
    "description": "Compute exact cosine similarity, dot product, and L2 vector distance.",
    "category": "aiml",
    "group": "RAG, Datasets & Knowledge Graphs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "bm25_term_weight_calc",
    "description": "Compute IDF and BM25 term relevance weights.",
    "category": "aiml",
    "group": "RAG, Datasets & Knowledge Graphs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "citation_grounding_overlap",
    "description": "Measure lexical grounding overlap between generated claims and sources.",
    "category": "aiml",
    "group": "RAG, Datasets & Knowledge Graphs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "jsonl_corpus_schema_audit",
    "description": "Validate JSONL dataset lines for syntax and non-empty records.",
    "category": "aiml",
    "group": "RAG, Datasets & Knowledge Graphs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "minhash_duplicate_detector",
    "description": "Detect near-duplicate text documents using shingle Jaccard similarity.",
    "category": "aiml",
    "group": "RAG, Datasets & Knowledge Graphs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "dataset_class_balance_audit",
    "description": "Compute class distribution entropy and imbalance ratios.",
    "category": "aiml",
    "group": "RAG, Datasets & Knowledge Graphs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "train_eval_leakage_check",
    "description": "Detect train/eval split leakage across benchmark examples.",
    "category": "aiml",
    "group": "RAG, Datasets & Knowledge Graphs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "synthetic_data_quality_lint",
    "description": "Screen synthetic records for refusal boilerplate and length quality.",
    "category": "aiml",
    "group": "RAG, Datasets & Knowledge Graphs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "tokenizer_efficiency_estimator",
    "description": "Estimate BPE token count and chars/token across multilingual text.",
    "category": "aiml",
    "group": "RAG, Datasets & Knowledge Graphs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "kg_entity_relation_extract",
    "description": "Extract structured entity-relation triples for Knowledge Graphs.",
    "category": "aiml",
    "group": "RAG, Datasets & Knowledge Graphs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "kg_graph_density_audit",
    "description": "Analyze Knowledge Graph node count, edge count, and graph density.",
    "category": "aiml",
    "group": "RAG, Datasets & Knowledge Graphs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "temporal_memory_decay_calc",
    "description": "Compute exponential memory retention weight across age and half-life.",
    "category": "aiml",
    "group": "RAG, Datasets & Knowledge Graphs",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "quant_size_bandwidth_calc",
    "description": "Estimate weight sizes and memory-bandwidth tok/s across BF16/FP8/INT4.",
    "category": "aiml",
    "group": "Inference, MLOps, Eval & Safety",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "speculative_decoding_speedup",
    "description": "Calculate theoretical speedup of speculative draft decoding.",
    "category": "aiml",
    "group": "Inference, MLOps, Eval & Safety",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "parallelism_topology_planner",
    "description": "Plan Tensor/Pipeline/Data Parallelism across GPU clusters.",
    "category": "aiml",
    "group": "Inference, MLOps, Eval & Safety",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "ttft_tpot_latency_analyzer",
    "description": "Compute p50/p95/p99 percentiles for TTFT and TPOT serving telemetry.",
    "category": "aiml",
    "group": "Inference, MLOps, Eval & Safety",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "token_unit_economics_calc",
    "description": "Model monthly API token costs vs request volume and prompt sizes.",
    "category": "aiml",
    "group": "Inference, MLOps, Eval & Safety",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "prompt_cache_hit_optimizer",
    "description": "Estimate cost reduction from KV/prompt prefix caching.",
    "category": "aiml",
    "group": "Inference, MLOps, Eval & Safety",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "multi_provider_router_score",
    "description": "Score and rank multi-provider failover routes by latency and reliability.",
    "category": "aiml",
    "group": "Inference, MLOps, Eval & Safety",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "edge_npu_fit_checker",
    "description": "Verify INT4 model RAM fit on laptop CPU and mobile NPU hardware.",
    "category": "aiml",
    "group": "Inference, MLOps, Eval & Safety",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "eval_exact_f1_rouge_calc",
    "description": "Compute Exact Match, Precision, Recall, and token-F1 eval scores.",
    "category": "aiml",
    "group": "Inference, MLOps, Eval & Safety",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "pass_at_k_code_eval_calc",
    "description": "Compute unbiased pass@k score for automated code benchmarks.",
    "category": "aiml",
    "group": "Inference, MLOps, Eval & Safety",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "elo_arena_rating_calc",
    "description": "Update pairwise Arena Elo ratings from human/LLM judge results.",
    "category": "aiml",
    "group": "Inference, MLOps, Eval & Safety",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "classification_calibration_calc",
    "description": "Compute confusion-matrix accuracy, precision, recall, and F1.",
    "category": "aiml",
    "group": "Inference, MLOps, Eval & Safety",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "hallucination_grounding_audit",
    "description": "Flag ungrounded numeric claims missing from source context.",
    "category": "aiml",
    "group": "Inference, MLOps, Eval & Safety",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  },
  {
    "name": "model_card_release_gate",
    "description": "Run pre-release ML model card and safety gate checklist.",
    "category": "aiml",
    "group": "Inference, MLOps, Eval & Safety",
    "parameters": {
      "type": "object",
      "properties": {
        "text": {
          "type": "string"
        }
      }
    }
  }
];

export const ARSENAL_TOOL_COUNT = ARSENAL_TOOLS.length;

