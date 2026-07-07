import { McpClient } from '../../protocol/client.js';
import { runDoctor } from '../../doctor/runner.js';
import type { ParsedCliArgs } from '../args.js';
import { statusBadge, style } from '../format.js';
import { createTransportFromArgs } from '../resolveTarget.js';

export async function runDoctorCommand(args: ParsedCliArgs): Promise<number> {
  const transport = createTransportFromArgs(args);
  const client = new McpClient({
    transport,
    defaultTimeoutMs: args.timeoutMs ?? 30_000,
  });

  try {
    const report = await runDoctor(client, { target: transport.label });

    if (args.json) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      return report.failed > 0 ? 1 : 0;
    }

    console.log(
      `${style('MCPector Doctor', 'bold', 'cyan')}  ${style(report.target, 'dim')}\n`,
    );

    for (const check of report.checks) {
      console.log(
        `  ${statusBadge(check.status)}  ${style(check.title, 'bold')}  ` +
          `${style(`${check.durationMs}ms`, 'dim')}`,
      );
      console.log(`        ${check.summary}`);
      if (check.details && check.details.length > 0) {
        for (const detail of check.details) {
          console.log(`        ${style(`• ${detail}`, 'dim')}`);
        }
      }
    }

    console.log('');
    console.log(
      `${style('Summary:', 'bold')} ${style(`${report.passed} passed`, 'green')}, ` +
        `${style(`${report.warnings} warnings`, 'yellow')}, ` +
        `${style(`${report.failed} failed`, 'red')}`,
    );

    return report.failed > 0 ? 1 : 0;
  } finally {
    await client.close();
  }
}
