/** Which project this window is on. It is in the address, so every window can have its own. */
import { EXTENSION } from '../engine/project.ts';
import type { ProjectInfo } from '../engine/protocol.ts';
import { Refusal } from '../engine/source.ts';

export const PROJECT = (new URLSearchParams(location.search).get('project') ?? '').normalize('NFC');
/** The address of a project, or of the list of them. */
export const addressOf = (project?: string): string => (project ? `/?project=${encodeURIComponent(project)}` : '/');
/** A picture an agent was given. */
export const shotUrl = (id: number): string => `${location.origin}/shots/${encodeURIComponent(PROJECT)}/${id}`;
export const emojiUrl = (name: string): string => `${location.origin}/emojis/${encodeURIComponent(PROJECT)}/${name}`;

type Act = 'projects/create' | 'projects/receive' | 'projects/rename' | 'projects/delete' | 'projects/restore' | 'emoji';
export async function ask(act: Act, query: Record<string, string>, body?: Blob): Promise<{ name: string; kept: string }> {
  const res = await fetch(`/api/${act}?${new URLSearchParams(query)}`, { method: 'POST', ...(body ? { body } : {}) }).catch(() => undefined);
  if (!res) throw new Refusal('서버와 끊겨 있어요. 다시 이어지면 해 주세요.');
  const answer = await res.json().catch(() => ({}));
  if (!res.ok) throw new Refusal(answer.message ?? '처리하지 못했어요. 다시 해 주세요.');
  return answer;
}
export async function projects(): Promise<{ projects: ProjectInfo[]; only?: string }> {
  const res = await fetch('/api/projects').catch(() => undefined);
  if (!res?.ok) throw new Refusal('서버와 끊겨 있어요. 다시 이어지면 해 주세요.');
  return res.json();
}

/** What the file dialog offers. Files from before the extension was there end in .json. */
export const ACCEPT = `${EXTENSION},.json`;
/** Makes a project of a file, named after it, and returns the name it got. */
export async function receive(file: File): Promise<string> {
  return (await ask('projects/receive', { name: file.name.replace(/\.(dstory|json)$/i, '') }, file)).name;
}
