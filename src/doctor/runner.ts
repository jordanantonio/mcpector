import type { McpClient } from '../protocol/client.js';
import {
  checkErrorHandling,
  checkHandshakeSpeed,
  checkPingResponsiveness,
  checkServerIdentity,
  checkStderrCleanliness,
  checkToolSchemas,
} from './checks.js';
import type { CheckResult, CheckStatus, DoctorReport, DoctorThresholds } from './types.js';

export interface RunDoctorOptions {
  target?: string;
  stderrLines?: string[];
  thresholds?: DoctorThresholds;
}

export async function runDoctor(
  client: McpClient,
  options: RunDoctorOptions = {},
): Promise<DoctorReport> {
  const capturedStderr: string[] = [...(options.stderrLines ?? [])];
  const unsub = client.on('stderr', (entry) => {
    capturedStderr.push(entry.line);
  });

  try {
    if (!client.isConnected) {
      await client.connect();
    }

    const checks: CheckResult[] = [];
    checks.push(checkHandshakeSpeed(client, options.thresholds));
    checks.push(checkServerIdentity(client));
    checks.push(await checkPingResponsiveness(client, options.thresholds));
    checks.push(await checkToolSchemas(client));
    checks.push(await checkErrorHandling(client));
    checks.push(checkStderrCleanliness(capturedStderr));

    const passed = checks.filter((c) => c.status === 'pass').length;
    const warnings = checks.filter((c) => c.status === 'warn').length;
    const failed = checks.filter((c) => c.status === 'fail').length;
    const overall: CheckStatus = failed > 0 ? 'fail' : warnings > 0 ? 'warn' : 'pass';

    return {
      target: options.target ?? client.transport.label,
      serverInfo: client.serverInfo,
      protocolVersion: client.initializeResult?.protocolVersion,
      timestamp: new Date().toISOString(),
      passed,
      warnings,
      failed,
      overall,
      checks,
    };
  } finally {
    unsub();
  }
}
