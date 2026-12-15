// Minimal linear XML tokenizer for untrusted SAP responses. Every character
// is consumed once, so hostile input cannot cause regex backtracking. No DTD
// or entity expansion beyond the five predefined entities.
import { check } from "./build";

export const MAX_TAG = 8192;
export type Token =
  | {
      kind: "open";
      name: string;
      attrs: Record<string, string>;
      empty: boolean;
    }
  | { kind: "close"; name: string }
  | { kind: "text"; text: string };

const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};
export function decode(s: string) {
  return s.replace(/&(amp|lt|gt|quot|apos);/g, (_, k: string) => entities[k]);
}
const local = (qname: string) => qname.slice(qname.indexOf(":") + 1);

const ws = (c: string) => c === " " || c === "\t" || c === "\n" || c === "\r";
function attributes(body: string) {
  const attrs: Record<string, string> = Object.create(null);
  let i = 0;
  const skip = () => {
    while (i < body.length && ws(body[i])) i++;
  };
  for (skip(); i < body.length; skip()) {
    const start = i;
    while (i < body.length && body[i] !== "=" && !ws(body[i])) i++;
    const name = body.slice(start, i);
    skip();
    check(name && body[i] === "=", "Unexpected document");
    i++;
    skip();
    const quote = body[i];
    check(quote === '"' || quote === "'", "Unexpected document");
    const end = body.indexOf(quote, i + 1);
    check(end > 0, "Unexpected document");
    attrs[local(name)] = decode(body.slice(i + 1, end));
    i = end + 1;
  }
  return attrs;
}
export function* tokens(xml: string): Generator<Token> {
  let i = 0;
  while (i < xml.length) {
    const lt = xml.indexOf("<", i);
    if (lt < 0) {
      yield { kind: "text", text: decode(xml.slice(i)) };
      return;
    }
    if (lt > i) yield { kind: "text", text: decode(xml.slice(i, lt)) };
    if (xml.startsWith("<![CDATA[", lt)) {
      const end = xml.indexOf("]]>", lt);
      check(end > 0, "Unexpected document");
      yield { kind: "text", text: xml.slice(lt + 9, end) };
      i = end + 3;
      continue;
    }
    if (xml.startsWith("<!--", lt)) {
      const end = xml.indexOf("-->", lt);
      check(end > 0, "Unexpected document");
      i = end + 3;
      continue;
    }
    const gt = xml.indexOf(">", lt);
    check(gt > 0 && gt - lt <= MAX_TAG, "Unexpected document");
    const raw = xml.slice(lt + 1, gt);
    check(!raw.includes("<"), "Unexpected document");
    i = gt + 1;
    if (raw.startsWith("?")) continue;
    check(!raw.startsWith("!"), "Unexpected document");
    if (raw.startsWith("/")) {
      yield { kind: "close", name: local(raw.slice(1).trim()) };
      continue;
    }
    const empty = raw.endsWith("/");
    const body = empty ? raw.slice(0, -1) : raw;
    const sp = body.search(/\s/);
    const qname = sp < 0 ? body : body.slice(0, sp);
    yield {
      kind: "open",
      name: local(qname),
      attrs: sp < 0 ? Object.create(null) : attributes(body.slice(sp)),
      empty,
    };
  }
}
