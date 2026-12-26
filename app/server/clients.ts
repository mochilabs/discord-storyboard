/** Which agent tool is asking, so that a cursor carries its name when the agent gives none. */
import type { IncomingMessage } from 'node:http';

/** Tools go by several names: in what they send, and in what they say when they connect. */
const TOOLS: Array<[RegExp, string]> = [
  [/claude/i, 'Claude'],
  [/codex/i, 'Codex'],
  [/gemini/i, 'Gemini'],
  [/antigravity|\bagy\b/i, 'Antigravity'],
  [/opencode/i, 'OpenCode'],
  [/cursor/i, 'Cursor'],
  [/copilot|visual studio code|vscode/i, 'Copilot'],
  [/windsurf/i, 'Windsurf'],
];
const UNKNOWN = 'Agent';
const known = (text: string | undefined) => TOOLS.find(([is]) => is.test(text ?? ''))?.[1];

/** What tools with a name nobody can tell from their requests said when they connected. */
const introduced = new Map<string, string>();
const key = (req: IncomingMessage) => `${req.headers['user-agent'] ?? ''} ${req.socket.remoteAddress ?? ''}`;

export function introduce(req: IncomingMessage, client: { name?: string; title?: string } | undefined): void {
  const name = known(client?.name) ?? (client?.title || client?.name);
  if (!name) return;
  introduced.delete(key(req));
  introduced.set(key(req), name);
  for (const old of introduced.keys()) if (introduced.size > 50) introduced.delete(old);
}
export const toolOf = (req: IncomingMessage): string => known(req.headers['user-agent']) ?? introduced.get(key(req)) ?? UNKNOWN;
