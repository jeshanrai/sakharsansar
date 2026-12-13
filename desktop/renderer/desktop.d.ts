export interface SetupInfo {
  configured: boolean;
  /** "host / database", never the password. */
  database: string | null;
  hasEmailKey: boolean;
  version: string;
}

export interface SetupInput {
  databaseUrl?: string;
  resendApiKey?: string;
  removeEmailKey?: boolean;
}

export type TestResult =
  | { ok: true; admins: number; missing: string[]; fixes: string[]; database: string }
  | { ok: false; error: string; database?: string };

export type SaveResult = { ok: true; restart: boolean } | { ok: false; error: string };

declare global {
  interface Window {
    desktop: {
      info(): Promise<SetupInfo>;
      test(input: SetupInput): Promise<TestResult>;
      save(input: SetupInput): Promise<SaveResult>;
    };
  }
}
