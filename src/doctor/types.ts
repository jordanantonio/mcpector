export type CheckStatus = 'pass' | 'warn' | 'fail';

export interface CheckResult {
  id: string;
  title: string;
  status: CheckStatus;
  summary: string;
  durationMs: number;
  details?: string[];
}

export interface DoctorThresholds {
  handshakeWarnMs?: number;
  handshakeFailMs?: number;
  pingWarnMs?: number;
  pingFailMs?: number;
}

export interface DoctorReport {
  target: string;
  serverInfo?: {
    name: string;
    version: string;
  };
  protocolVersion?: string;
  timestamp: string;
  passed: number;
  warnings: number;
  failed: number;
  overall: CheckStatus;
  checks: CheckResult[];
}
