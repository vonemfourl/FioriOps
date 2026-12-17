// The XML tokenizer's entity decoding (src/xml.ts).
const { test } = require("node:test"),
  a = require("node:assert/strict");
const { decode, tokens } = require("../out/xml");

test("numeric character references are decoded, decimal and hex, in one pass", () => {
  a.equal(decode("a&#38;b&#x2F;c&#X2f;d&#xe9;"), "a&b/c/dé");
  a.equal(decode("&#128512;"), "😀");
  a.equal(decode("&#9;&#10;&#13;"), "\t\n\r");
  // One pass: the result of a decoded entity is not decoded again.
  a.equal(decode("&amp;#60;"), "&#60;");
  a.equal(decode("&amp;amp;"), "&amp;");
});
test("references to NUL, controls, surrogates or past U+10FFFF stay as written", () => {
  for (const s of [
    "&#0;",
    "&#x1;",
    "&#x1F;",
    "&#127;",
    "&#x9F;",
    "&#xD800;",
    "&#xDFFF;",
    "&#x110000;",
    "&#99999999;",
    "&#;",
    "&#x;",
    "&#xG1;",
  ])
    a.equal(decode(s), s, s);
});
test("attributes and text decode numeric references", () => {
  const t = [...tokens('<a n="x&#x2F;y">1&#60;2</a>')];
  a.equal(t[0].attrs.n, "x/y");
  a.equal(t[1].text, "1<2");
});
