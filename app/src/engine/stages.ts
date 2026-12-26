/** Takes finished code apart, so that a screen can be put together in front of people one component at a time. */
import { callStart, parseSource, walk, type Range } from './source.ts';

interface Piece extends Range {
  /** Tells whether the code had this piece before: its custom_id, or else its text. */
  key: string;
}

/** Every component that can be left out with the code still standing, in the order they are written. */
function pieces(source: string): Piece[] {
  const found: Piece[] = [];
  walk(parseSource(source), undefined as never, (node) => {
    const name = node.type === 'CallExpression' && node.callee.type === 'MemberExpression' ? node.callee.property.name : undefined;
    if (!name || !/^add\w*Components$/.test(name) || !node.arguments.length) return;
    const key = (from: number, to: number) => {
      const text = source.slice(from, to);
      return /setCustomId\(\s*(['"`].*?['"`])/.exec(text)?.[1] ?? text;
    };
    const [first, ...rest] = node.arguments;
    const start = callStart(source, node.callee);
    // Inside another component the first one comes along with it: a row is never seen empty.
    const inner = found.some((p) => p.start < start && p.end > node.end);
    if (!inner) found.push({ start, end: node.end, key: `${name} ${key(first.start, first.end)}` });
    let before = first.end;
    for (const arg of rest) {
      found.push({ start: before, end: arg.end, key: key(arg.start, arg.end) });
      before = arg.end;
    }
  });
  return found.sort((a, b) => a.start - b.start || b.end - a.end);
}

/**
 * The steps from one text of a file to the next, each with one new component more than the last. The final one is
 * `after` itself. There is only that one when nothing much is new, or when the code cannot be read.
 */
export function stages(before: string, after: string): string[] {
  try {
    const all = pieces(after);
    const known = pieces(before).map((p) => p.key);
    const had = known.length;
    const fresh = all.filter(({ key }) => {
      const at = known.indexOf(key);
      if (at >= 0) known.splice(at, 1);
      return at < 0;
    });
    if (fresh.length < 2 || all.length <= had) return [after];
    const steps = fresh.map((_, n) => {
      let [out, at] = ['', 0];
      for (const { start, end } of fresh.slice(n)) {
        if (start < at) continue; // Gone with the one around it.
        out += after.slice(at, start);
        at = end;
      }
      return out + after.slice(at);
    });
    for (const step of steps) parseSource(step);
    return [...steps, after];
  } catch {
    return [after];
  }
}
