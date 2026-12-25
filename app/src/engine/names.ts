export const SHARED = 'shared.ts';
export const FLOW = 'flow.ts';
export const fileOf = (id: string): string => `screens/${id}.ts`;
export const idOf = (file: string): string | undefined => /^screens\/([^/\\]+)\.ts$/.exec(file)?.[1];
