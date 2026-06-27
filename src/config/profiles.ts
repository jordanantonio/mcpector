import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface ConnectionProfile {
  name: string;
  transport: 'stdio' | 'http';
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  createdAt: string;
}

export class ProfileStore {
  private readonly filePath: string;

  constructor(filePath?: string) {
    this.filePath = filePath ?? path.join(os.homedir(), '.mcpector', 'profiles.json');
  }

  list(): ConnectionProfile[] {
    if (!fs.existsSync(this.filePath)) return [];
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ConnectionProfile[]) : [];
    } catch {
      return [];
    }
  }

  get(name: string): ConnectionProfile | undefined {
    return this.list().find((p) => p.name === name);
  }

  save(profile: Omit<ConnectionProfile, 'createdAt'>): ConnectionProfile {
    const existing = this.list().filter((p) => p.name !== profile.name);
    const full: ConnectionProfile = {
      ...profile,
      createdAt: new Date().toISOString(),
    };
    existing.push(full);
    this.writeAll(existing);
    return full;
  }

  delete(name: string): boolean {
    const current = this.list();
    const filtered = current.filter((p) => p.name !== name);
    if (filtered.length === current.length) return false;
    this.writeAll(filtered);
    return true;
  }

  private writeAll(profiles: ConnectionProfile[]): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(this.filePath, `${JSON.stringify(profiles, null, 2)}\n`, 'utf8');
  }
}
