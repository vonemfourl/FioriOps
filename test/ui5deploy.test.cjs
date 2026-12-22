const { test } = require("node:test"),
  a = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path");
const {
  detect,
  readTarget,
  MAX_YAML_BYTES,
  DROPPED,
  logged,
} = require("../out/ui5deploy");
const {
  DEPLOY_FILE,
  settle,
  hint,
  stale,
  shared,
  deviations,
  leading,
  byClient,
  byTarget,
  matched,
  expects,
  propose,
  RULES,
  loadConfig,
} = require("../out/config");
const { httpsOrigin } = require("../out/session");

// As the SAP Fiori generator writes it (npx fiori add deploy-config).
const SAMPLE = `# yaml-language-server: $schema=https://sap.github.io/ui5-tooling/schema/ui5.yaml.json
specVersion: "3.1"
metadata:
  name: com.example.travel
type: application
builder:
  resources:
    excludes:
      - /test/**
      - /localService/**
  customTasks:
    - name: deploy-to-abap
      afterTask: generateCachebusterInfo
      configuration:
        target:
          url: https://sap.example.com:44300
          client: "100"
        app:
          name: ZTRAVEL_APP
          description: Travel approvals
          package: ZFIORI
          transport: DEVK900123
        exclude:
          - /test/
`;
const ALL = {
  url: "https://sap.example.com:44300",
  client: "100",
  bsp: "ZTRAVEL_APP",
  package: "ZFIORI",
  description: "Travel approvals",
  transport: "DEVK900123",
};
const READ =
  "ui5-deploy.yaml: proposals read from target.url, target.client, app.name, app.package, app.description, app.transport";
/** A file with this task configuration, indented by eight spaces. */
const task = (configuration, before = "") =>
  before +
  "builder:\n  customTasks:\n    - name: deploy-to-abap\n      configuration:\n" +
  configuration
    .split("\n")
    .map((l) => (l ? "        " + l : l))
    .join("\n") +
  "\n";
const NOT_UNDERSTOOD =
  /^ui5-deploy\.yaml ignored: not understood \(line \d+\)\. Only plain block YAML without anchors, tags or tabs is read\.$/;
const unread = (text, line) => {
  const d = detect(text);
  a.equal(d.found, undefined, text);
  a.equal(d.notes.length, 1, text);
  a.match(d.notes[0], NOT_UNDERSTOOD, text);
  if (line) a.ok(d.notes[0].includes("(line " + line + ")"), d.notes[0]);
};

test("the generator's file: all six values are detected (SC-001)", () => {
  a.deepEqual(detect(SAMPLE), { found: ALL, notes: [READ] });
});

test("variants the generator and its users write", () => {
  // CRLF line endings and a byte order mark.
  a.deepEqual(detect("\ufeff" + SAMPLE.replace(/\n/g, "\r\n")).found, ALL);
  // Unquoted client, $TMP plain and quoted, an empty transport.
  for (const pkg of ["$TMP", '"$TMP"', "'$TMP'"])
    a.deepEqual(
      detect(
        task(
          `target:\n  url: https://sap.example.com\n  client: 100\napp:\n  name: ztravel_app\n  package: ${pkg}\n  transport: ""`,
        ),
      ),
      {
        found: {
          url: "https://sap.example.com",
          client: "100",
          bsp: "ZTRAVEL_APP",
          package: "$TMP",
        },
        notes: [
          "ui5-deploy.yaml: proposals read from target.url, target.client, app.name, app.package",
        ],
      },
    );
  // Comments, quotes, escapes, a sequence at the indentation of its key,
  // flow sequences, a quoted key and keys the reader has no use for.
  const d = detect(`# comment
specVersion: '3.1' # trailing comment
"metadata":
  name: 'it''s' # quoted
  tags: [a, "b, c", 'd']
  none: []
builder:
  customTasks:
  - name: some-other-task
    afterTask: replaceVersion
  -   name: "deploy-to-abap"   # the task
      configuration:
        yes: true
        target:
            url:   https://sap.example.com:44300   # dev

            client: '200'
        app:
          name: "/ABC/TRAVEL"
          description: "Reise: \\"Antr\\u00e4ge\\" #1"
          package: zfiori_pkg
          transport: devk900123
        exclude:
        - /test/
        - "*.md"
`);
  a.deepEqual(d.found, {
    url: "https://sap.example.com:44300",
    client: "200",
    bsp: "/ABC/TRAVEL",
    package: "ZFIORI_PKG",
    description: 'Reise: "Anträge" #1',
    transport: "DEVK900123",
  });
  // No value, ~ and null mean that nothing is named.
  a.deepEqual(
    detect(
      task(
        "target:\n  client: ~\n  url:\napp:\n  name: ZAPP\n  package: null\n  description: ''",
      ),
    ),
    {
      found: { bsp: "ZAPP" },
      notes: ["ui5-deploy.yaml: proposals read from app.name"],
    },
  );
});

test("credentials and destination never leave the reader (FR-005)", () => {
  const S = "S3NTINEL";
  a.ok(
    ["credentials", "username", "password", "destination"].every((k) =>
      DROPPED.includes(k),
    ),
  );
  const texts = [
    // Understood: credential keys at several places, an invalid name, a URL
    // with a user and a password.
    task(
      `target:
  url: https://${S}:${S}@sap.example.com
  client: "100"
  destination: ${S}_DEST
  Destination: "${S}"
  credentials:
    username: env:${S}_USER
    password: env:${S}_PASS
  USERNAME: ${S}
app:
  name: ${S}_TOO_LONG_FOR_A_BSP
  package: ZFIORI
  description: "${S}\\u202e"
  transport: ${S}
credentials:
  - password: ${S}
  - [${S}, "${S}"]`,
      `password: ${S}\ntoken: '${S}'\n`,
    ),
    // Not understood: the malformed line holds it.
    task(`target:\n  url: https://sap.example.com\n  password: &${S} ${S}`),
    task(`app:\n  name: ZAPP\ncredentials:\n  password: "${S}`),
    `${S}\n`,
    `key: ${S}\n\tkey: ${S}\n`,
    task(`app:\n  name: ${S}\n  name: ${S}`),
    // No task: nothing of the file is used.
    `builder:\n  customTasks:\n    - name: ${S}\n      destination: ${S}\n`,
  ];
  const first = detect(texts[0]);
  a.deepEqual(first.found, { client: "100", package: "ZFIORI" });
  a.deepEqual(first.notes, [
    "ui5-deploy.yaml: invalid configuration.target.url ignored",
    "ui5-deploy.yaml: invalid configuration.app.name ignored",
    "ui5-deploy.yaml: invalid configuration.app.description ignored",
    "ui5-deploy.yaml: invalid configuration.app.transport ignored",
    "ui5-deploy.yaml: proposals read from target.client, app.package",
  ]);
  for (const t of texts) {
    let out;
    a.doesNotThrow(() => (out = detect(t)));
    a.ok(!JSON.stringify(out).toUpperCase().includes(S), t);
    a.ok(!require("node:util").inspect(out, { depth: 9 }).includes(S), t);
  }
  // The same from a file, with the root folder named like the sentinel left
  // out of the notes too.
  return (async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "fdm-yaml-" + S));
    for (const t of texts) {
      await fs.writeFile(path.join(root, DEPLOY_FILE), t);
      a.ok(!JSON.stringify(await readTarget(root)).includes(S), t);
    }
    await fs.rm(root, { recursive: true });
  })();
});

test("YAML outside the subset: the whole file is ignored, never guessed (FR-006)", () => {
  // Each stands in a part of the file the reader has no use for: the values
  // of the task are fine, and still nothing is read.
  const good = task(
    "target:\n  client: '100'\napp:\n  name: ZAPP\n  package: ZFIORI",
  );
  a.ok(detect(good).found);
  for (const bad of [
    "base: &anchor\n  a: 1\n", // anchor
    "a: &x 1\n",
    "a: *x\n", // alias
    "list:\n  - *x\n",
    "a: !!str 1\n", // tag
    "a: !custom\n",
    "a: |\n  text\n", // block scalars
    "a: >-\n  text\n",
    "a: {b: c}\n", // flow mapping
    "a: {}\n",
    "a: [b, [c]]\n", // nested flow sequence
    "a: [b, {c: d}]\n",
    "a: [b: c]\n",
    "a: [b,\n  c]\n", // flow sequence over two lines
    "a: [b\n",
    "a: [b] c\n",
    "a: b\n  c\n", // plain scalar over two lines
    'a: "b\n  c"\n', // quoted scalar over two lines
    "a: 'b\n",
    'a: "b" c\n',
    'a: "\\q"\n', // escapes the reader does not know
    'a: "\\x4"\n',
    'a: "\\N"\n',
    "a: 1\na: 2\n", // duplicate key
    "<<: {a: 1}\n", // merge key
    "<<:\n  a: 1\n",
    "? a\n: b\n", // complex key
    "a:\tb\n", // tabs
    "a:\n\tb: c\n",
    "a: b # c\t\n",
    "a: b\rc: d\n", // a carriage return that ends no line
    "a: b\u0000\n",
    "a: b: c\n", // not YAML at all
    "a: b:\n",
    "a\n",
    "- a\n- b\nc: d\n",
    "a: 1\n- b\n",
    "a:\n    b: 1\n  c: 2\n", // indentation that closes no block
    "a:\n  - b\n   - c\n",
    "- - a\n", // sequence in a sequence on one line
    "a: @b\n", // reserved indicators
    "a: `b\n",
    "a: %b\n",
    "a: , b\n",
    "a: - b\n",
    ": b\n",
    "%YAML 1.2\n", // directive
  ]) {
    unread(bad + good);
    unread(good + bad);
  }
  // Several documents and document markers.
  // A leading "---" opens the one document; a second one is refused.
  a.ok(detect(good).found);
  a.deepEqual(detect("---\n" + good).found, detect(good).found);
  a.deepEqual(detect("# c\n--- # start\n" + good).found, detect(good).found);
  unread("---\n---\n" + good, 2);
  unread("--- key: v\n" + good, 1);
  unread(good + "---\n" + good);
  unread(good + "...\n");
  // The note names the line, not what stands there.
  unread(good + "\n\na: *alias\n", good.split("\n").length + 2);
  // Too deep, and a key that would be dangerous on a plain object.
  unread(
    Array.from({ length: 60 }, (_, i) => " ".repeat(i) + "k:").join("\n") +
      "\n",
  );
  for (const key of ["__proto__", "constructor", "toString", "hasOwnProperty"])
    a.deepEqual(
      detect(key + ":\n  polluted: yes\n" + good).found,
      detect(good).found,
    );
  a.equal({}.polluted, undefined);
});

test("a hostile file is read in a short time", () => {
  const started = Date.now();
  for (const text of [
    "a: " + "[".repeat(60000),
    "a: " + '"\\'.repeat(30000),
    "a: " + "'".repeat(60001),
    "- ".repeat(30000),
    ("a" + ": ".repeat(8) + "\n").repeat(3000),
    "a:\n" + " - b\n".repeat(12000),
    Array.from({ length: 12000 }, (_, i) => "k" + i + ": v").join("\n"),
    "a: " + "1".repeat(30000) + "e" + "1".repeat(30000) + "x",
    task("target:\n  client: " + "1_".repeat(30000) + "x"),
    task("app:\n  transport: " + "1:1".repeat(20000) + "x"),
  ])
    a.doesNotThrow(() => detect(text));
  a.ok(Date.now() - started < 3000);
});

test("no deploy-to-abap task: ignored with one line", () => {
  const NONE =
    "ui5-deploy.yaml ignored: no deploy-to-abap task under builder.customTasks";
  for (const text of [
    "",
    "\ufeff",
    "# only a comment\n",
    "specVersion: '3.1'\n",
    "builder:\n",
    "builder: text\n",
    "builder:\n  customTasks:\n",
    "builder:\n  customTasks: text\n",
    "builder:\n  customTasks:\n    name: deploy-to-abap\n",
    "builder:\n  customTasks:\n    - deploy-to-abap\n",
    "builder:\n  customTasks:\n    - name: ui5-task-zipper\n",
    "builder:\n  customTasks:\n    - name: [deploy-to-abap]\n",
    "- name: deploy-to-abap\n",
    // Only builder.customTasks is looked at.
    "server:\n  customMiddleware:\n    - name: deploy-to-abap\n      configuration:\n        app:\n          name: ZAPP\n",
    "customTasks:\n  - name: deploy-to-abap\n    configuration:\n      app:\n        name: ZAPP\n",
  ])
    a.deepEqual(detect(text), { notes: [NONE] }, text);
  // A task that names nothing: no proposals and nothing to report.
  for (const configuration of [
    "target:",
    "app: text",
    "exclude:\n  - /test/",
    "app:\n  name: ''\n  transport: ~",
  ])
    a.deepEqual(detect(task(configuration)), { notes: [] });
  a.deepEqual(
    detect("builder:\n  customTasks:\n    - name: deploy-to-abap\n"),
    { notes: [] },
  );
});

test("several deploy-to-abap tasks: the first is used and the log says so", () => {
  const two = (first, second) =>
    "builder:\n  customTasks:\n" +
    [first, second]
      .map(
        (name) =>
          "    - name: deploy-to-abap\n      configuration:\n        app:\n" +
          (name
            ? "          name: " + name + "\n"
            : "          package: 'Z PKG'\n"),
      )
      .join("");
  const SEVERAL =
    "ui5-deploy.yaml: several deploy-to-abap tasks, the first is used";
  a.deepEqual(detect(two("ZFIRST", "ZSECOND")), {
    found: { bsp: "ZFIRST" },
    notes: [SEVERAL, "ui5-deploy.yaml: proposals read from app.name"],
  });
  // An unusable first task is not replaced by the second.
  a.deepEqual(detect(two("", "ZSECOND")), {
    notes: [
      SEVERAL,
      "ui5-deploy.yaml: invalid configuration.app.package ignored",
    ],
  });
});

test("values pass the rules for typed values; an invalid one is named by key (FR-003)", () => {
  const only = (group, name, value) =>
    detect(task(group + ":\n  " + name + ": " + value + "\nextra:\n  k: v"));
  const bad = (group, name, value) =>
    a.deepEqual(
      only(group, name, value),
      {
        notes: [
          "ui5-deploy.yaml: invalid configuration." +
            group +
            "." +
            name +
            " ignored",
        ],
      },
      name + " " + value,
    );
  const good = (group, name, value, k, expected) =>
    a.deepEqual(only(group, name, value).found, { [k]: expected }, value);

  good(
    "target",
    "url",
    "https://sap.example.com",
    "url",
    "https://sap.example.com",
  );
  good(
    "target",
    "url",
    '"https://sap.example.com:8443"',
    "url",
    "https://sap.example.com:8443",
  );
  for (const url of [
    "http://sap.example.com", // not HTTPS
    "https://sap.example.com/", // trailing slash, as for a typed address
    "https://sap.example.com/sap/bc",
    "https://sap.example.com:443", // not the form of an origin
    "https://SAP.example.com",
    "https://user@sap.example.com",
    "https://user:secret@sap.example.com",
    "https://sap.example.com?sap-client=100",
    "sap.example.com",
    "env:URL",
    "[https://sap.example.com]",
    '"https://' + "a".repeat(250) + '.example.com"',
  ])
    bad("target", "url", url);

  good("target", "client", "100", "client", "100");
  good("target", "client", '"001"', "client", "001");
  good("target", "client", "'000'", "client", "000");
  for (const client of [
    "001", // unquoted: parsers read it as 1
    "010",
    "1e2",
    "0x64",
    "1_0_0",
    "100.0",
    "+100",
    '"1000"',
    '"10"',
    "abc",
    "true",
    "[100]",
    "env:CLIENT",
  ])
    bad("target", "client", client);
  a.deepEqual(only("target", "client", "\n    nested: '100'").notes, [
    "ui5-deploy.yaml: invalid configuration.target.client ignored",
  ]);

  good("app", "name", "zapp", "bsp", "ZAPP");
  good("app", "name", "/ns/app", "bsp", "/NS/APP");
  for (const name of [
    "Z234567890123456",
    "Z-APP",
    '"Z APP"',
    "true",
    "No",
    "1.5",
    "2024-01-01",
    "12:30",
    "[ZAPP]",
  ])
    bad("app", "name", name);

  good("app", "package", "$tmp", "package", "$TMP");
  good("app", "package", "/ns/pkg", "package", "/NS/PKG");
  for (const pkg of ["Z PKG", '"Z*"', '"' + "Z".repeat(31) + '"'])
    bad("app", "package", pkg);

  good(
    "app",
    "description",
    "3rd party orders",
    "description",
    "3rd party orders",
  );
  good("app", "description", "x".repeat(60), "description", "x".repeat(60));
  good("app", "description", "2024", "description", "2024");
  for (const description of [
    "x".repeat(61),
    '"line\\nbreak"',
    '"tab\\tin it"',
    '"\\u202eflipped"',
    '" "',
    "yes",
    "1.0",
  ])
    bad("app", "description", description);

  good("app", "transport", "DEVK900123", "transport", "DEVK900123");
  good("app", "transport", "d01k900123", "transport", "D01K900123");
  for (const transport of [
    "DEVK90012",
    "DEVX900123",
    "900123",
    "env:TR",
    "<TR>",
  ])
    bad("app", "transport", transport);

  // One invalid value does not cost the others.
  a.deepEqual(
    detect(SAMPLE.replace('"100"', '"1000"').replace("ZFIORI", "Z FIORI")),
    {
      found: {
        url: ALL.url,
        bsp: ALL.bsp,
        description: ALL.description,
        transport: ALL.transport,
      },
      notes: [
        "ui5-deploy.yaml: invalid configuration.target.client ignored",
        "ui5-deploy.yaml: invalid configuration.app.package ignored",
        "ui5-deploy.yaml: proposals read from target.url, app.name, app.description, app.transport",
      ],
    },
  );
});

test("the file on disk: missing, a link, a folder, too large, not text", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "fdm-yaml-"));
  const root = async (name) => {
    const r = path.join(dir, name);
    await fs.mkdir(r);
    return r;
  };
  const file = (r) => path.join(r, DEPLOY_FILE);
  // No file: as before, and nothing in the log.
  a.deepEqual(await readTarget(await root("none")), { notes: [] });
  a.deepEqual(await readTarget(path.join(dir, "no-such-folder")), {
    notes: [],
  });

  const plain = await root("plain");
  await fs.writeFile(file(plain), SAMPLE);
  a.deepEqual(await readTarget(plain), { found: ALL, notes: [READ] });
  await fs.writeFile(
    file(plain),
    Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(SAMPLE)]),
  );
  a.deepEqual((await readTarget(plain)).found, ALL);

  const NOT_REGULAR = {
    notes: ["ui5-deploy.yaml ignored: not a regular file"],
  };
  const linked = await root("linked");
  await fs.symlink(file(plain), file(linked));
  a.deepEqual(await readTarget(linked), NOT_REGULAR);
  const dangling = await root("dangling");
  await fs.symlink(path.join(dir, "nothing"), file(dangling));
  a.deepEqual(await readTarget(dangling), NOT_REGULAR);
  const folder = await root("folder");
  await fs.mkdir(file(folder));
  a.deepEqual(await readTarget(folder), NOT_REGULAR);

  // The limit: 64 KiB are read, one byte more is not.
  const big = await root("big");
  const pad = (n) => SAMPLE + "#" + "x".repeat(n - SAMPLE.length - 2) + "\n";
  await fs.writeFile(file(big), pad(MAX_YAML_BYTES));
  a.equal((await fs.stat(file(big))).size, 64 * 1024);
  a.deepEqual((await readTarget(big)).found, ALL);
  await fs.writeFile(file(big), pad(MAX_YAML_BYTES + 1));
  a.deepEqual(await readTarget(big), {
    notes: ["ui5-deploy.yaml ignored: larger than 64 KiB"],
  });
  await fs.writeFile(file(big), Buffer.alloc(4 * 1024 * 1024, "a"));
  a.deepEqual(await readTarget(big), {
    notes: ["ui5-deploy.yaml ignored: larger than 64 KiB"],
  });

  const binary = await root("binary");
  await fs.writeFile(
    file(binary),
    Buffer.concat([Buffer.from(SAMPLE), Buffer.from([0xff, 0xfe, 0x00])]),
  );
  a.deepEqual(await readTarget(binary), {
    notes: ["ui5-deploy.yaml ignored: not UTF-8 text"],
  });
  // UTF-16, as some editors on Windows save it.
  await fs.writeFile(file(binary), Buffer.from("\ufeff" + SAMPLE, "utf16le"));
  a.equal((await readTarget(binary)).found, undefined);
  a.equal((await readTarget(binary)).notes.length, 1);

  if (process.getuid?.() !== 0 && process.platform !== "win32") {
    const locked = await root("locked");
    await fs.writeFile(file(locked), SAMPLE);
    await fs.chmod(file(locked), 0);
    a.deepEqual(await readTarget(locked), {
      notes: ["ui5-deploy.yaml ignored: could not be read"],
    });
  }
  await fs.rm(dir, { recursive: true });
});

test("precedence: ui5-deploy.yaml ranks below fdm.config.json and a remembered choice (FR-004)", () => {
  const all = {
    typed: "ZTYPED",
    remembered: "ZMINE",
    file: "ZFILE",
    detected: "ZYAML",
    fallback: "ZDEF",
  };
  a.equal(settle(all).from, "typed");
  // The remembered choice against fdm.config.json: as without the YAML.
  for (const seen of [undefined, "ZFILE", "ZOLD"])
    a.deepEqual(
      settle({ ...all, typed: undefined, seen }),
      settle({ remembered: "ZMINE", file: "ZFILE", seen, fallback: "ZDEF" }),
    );
  // fdm.config.json wins for the value it names (scenario 3).
  a.deepEqual(settle({ file: "ZFILE", detected: "ZYAML" }), {
    value: "ZFILE",
    from: "file",
  });
  // A remembered choice is never replaced by the YAML, whatever was seen.
  for (const seen of [undefined, "ZYAML", "ZOLD"])
    a.deepEqual(settle({ remembered: "ZMINE", detected: "ZYAML", seen }), {
      value: "ZMINE",
      from: "remembered",
    });
  a.deepEqual(settle({ detected: "ZYAML", fallback: "ZDEF" }), {
    value: "ZYAML",
    from: "yaml",
  });
  a.deepEqual(settle({ detected: "", fallback: "ZDEF" }), {
    value: "ZDEF",
    from: "default",
  });
  // The prompt names the file (scenario 1).
  a.equal(hint(settle({ detected: "ZYAML" })), ". Proposed by ui5-deploy.yaml");
  a.equal(
    hint(settle({ file: "ZFILE", detected: "ZYAML" })),
    ". Proposed by fdm.config.json",
  );
  a.equal(hint(settle({ remembered: "ZMINE", detected: "ZYAML" })), "");
  a.equal(hint(settle({})), "");

  a.deepEqual(propose("ZFILE", "ZYAML"), {
    value: "ZFILE",
    from: "fdm.config.json",
  });
  a.deepEqual(propose(undefined, "ZYAML"), {
    value: "ZYAML",
    from: "ui5-deploy.yaml",
  });
  a.deepEqual(propose(), { value: undefined, from: "ui5-deploy.yaml" });
  const items = [{ label: "ZA" }, { label: "$TMP" }];
  a.deepEqual(leading(items, "$TMP", undefined, DEPLOY_FILE), [
    { label: "$TMP", detail: "from ui5-deploy.yaml" },
    { label: "ZA" },
  ]);
  a.deepEqual(leading(items, "$TMP")[0].detail, "from fdm.config.json");
});

test("the YAML's values are no part of what makes a remembered choice stale", () => {
  // What ui5-deploy.yaml names has no way into these: they take the values
  // of fdm.config.json only, and a Detected has other keys than a Shared.
  const { found } = detect(SAMPLE);
  const config = { exclude: [], preloadExclude: [] };
  a.equal(shared({ ...config, ...{ url: found.url } }), undefined);
  a.deepEqual(
    stale(config, { bsp: "ZMINE", package: "ZPKG", client: "200" }, undefined),
    [],
  );
  a.deepEqual(
    deviations(config, { bsp: "ZMINE", package: "ZPKG", client: "200" }),
    [],
  );
});

test("connections that match the YAML's address and client come first (scenario 2)", () => {
  const list = [
    { id: "a", url: "https://other.example.com", client: "100" },
    { id: "b", url: "https://sap.example.com:44300", client: "200" },
    { id: "c", url: "https://other.example.com", client: "300" },
    { id: "d", url: "https://sap.example.com:44300", client: "100" },
  ];
  const ids = (l) => l.map((x) => x.id).join("");
  const before = JSON.stringify(list);
  const url = "https://sap.example.com:44300";
  // Address and client, then the client alone, then the rest in their order.
  a.equal(ids(byTarget(list, "100", url)), "dabc");
  a.equal(ids(byTarget(list, undefined, url)), "bdac");
  a.equal(ids(byTarget(list, "300", url)), "cabd");
  a.equal(ids(byTarget(list, "100", "https://unknown.example.com")), "adbc");
  // Without an address: exactly the order of fdm.config.json's client.
  for (const client of [undefined, "100", "200", "999"])
    a.deepEqual(byTarget(list, client), byClient(list, client));
  a.deepEqual(byTarget(list), list);
  a.equal(JSON.stringify(list), before);

  const d = { url, client: "100" };
  a.equal(
    matched(list[3], undefined, d),
    "address and client 100 from ui5-deploy.yaml",
  );
  a.equal(matched(list[0], undefined, d), "client 100 from ui5-deploy.yaml");
  a.equal(matched(list[1], undefined, d), undefined);
  a.equal(matched(list[1], undefined, { url }), "address from ui5-deploy.yaml");
  a.equal(matched(list[0], undefined, { url }), undefined);
  a.equal(matched(list[0], undefined, {}), undefined);
  // The client of fdm.config.json replaces the YAML's.
  a.equal(
    matched(list[1], "200", d),
    "client 200 from fdm.config.json · address from ui5-deploy.yaml",
  );
  a.equal(matched(list[3], "200", d), undefined);
  a.equal(matched(list[0], "100", {}), "client 100 from fdm.config.json");

  a.equal(expects(list, undefined, d), undefined);
  a.equal(expects(list, undefined, {}), undefined);
  a.equal(expects([], undefined, {}), undefined);
  a.equal(
    expects(list, undefined, { url, client: "300" }),
    "ui5-deploy.yaml names sap.example.com:44300 client 300; no saved connection matches it",
  );
  a.equal(
    expects(list, undefined, { url: "https://new.example.com" }),
    "ui5-deploy.yaml names new.example.com; no saved connection matches it",
  );
  a.equal(
    expects(list, undefined, { client: "999" }),
    "ui5-deploy.yaml names client 999; no saved connection matches it",
  );
  // fdm.config.json's client: the message of before, and only that one.
  a.equal(
    expects(list, "999", d),
    "fdm.config.json expects client 999; no saved connection has it",
  );
  a.equal(expects(list, "200", { url, client: "300" }), undefined);
});

test("httpsOrigin: the address rule for a connection", () => {
  a.equal(httpsOrigin("https://sap.example.com"), true);
  a.equal(httpsOrigin("https://sap.example.com:44300"), true);
  a.equal(httpsOrigin("https://sap.example.com/"), false);
  a.equal(httpsOrigin("http://sap.example.com"), false);
  a.equal(httpsOrigin("https://u:p@sap.example.com"), false);
  a.throws(() => httpsOrigin("sap.example.com"));
});

test("target.url: only a host of letters, digits, dots and hyphens is proposed", () => {
  const url = (x) => detect(task("target:\n  url: " + x));
  for (const x of [
    "https://sap.example.com",
    "https://sap-dev.example.com:44300",
    "https://10.0.0.1:8443",
  ])
    a.deepEqual(url(x).found, { url: x }, x);
  for (const x of [
    "https://$(alert)x.example:8443",
    "https://a'b.example",
    "https://a`b.example",
    "https://a{b}.example",
    "https://a!b.example",
    "https://a*b.example",
    "https://a+b.example",
    "https://a,b.example",
    "https://a;b.example",
    "https://a=b.example",
    "https://a~b.example",
    "https://a_b.example",
    '"https://[::1]:8443"',
  ])
    a.deepEqual(
      url(x),
      { notes: ["ui5-deploy.yaml: invalid configuration.target.url ignored"] },
      x,
    );
  // So the note of the connection list holds a host name and nothing else.
  a.equal(
    expects([], undefined, url("https://sap-dev.example.com:44300").found),
    "ui5-deploy.yaml names sap-dev.example.com:44300; no saved connection matches it",
  );
});

test("a value that starts with env: is never proposed, whatever the key", () => {
  const keys = [
    ["target", "url"],
    ["target", "client"],
    ["app", "name"],
    ["app", "package"],
    ["app", "description"],
    ["app", "transport"],
  ];
  for (const [group, name] of keys)
    for (const value of [
      "env:MY_SECRET_VAR",
      '"env:MY_SECRET_VAR"',
      "'env:MY_SECRET_VAR'",
      "ENV:MY_SECRET_VAR",
      '"env:"',
    ]) {
      const d = detect(task(group + ":\n  " + name + ": " + value));
      a.deepEqual(
        d,
        {
          notes: [
            "ui5-deploy.yaml: invalid configuration." +
              group +
              "." +
              name +
              " ignored",
          ],
        },
        name + " " + value,
      );
      a.ok(!JSON.stringify(d).includes("MY_SECRET_VAR"));
    }
  // The other values are still proposed, and text that only holds the word is.
  a.deepEqual(
    detect(task("app:\n  name: ZAPP\n  description: env:TEXT")).found,
    { bsp: "ZAPP" },
  );
  for (const x of ["Test env: dev", "environment", "envelope: 1"])
    a.deepEqual(
      detect(task("app:\n  description: '" + x + "'")).found,
      { description: x },
      x,
    );
});

test("description: what is not displayed is refused, in both project files", async (t) => {
  const yaml = (escaped) =>
    detect(task('app:\n  description: "' + escaped + '"'));
  const hidden = [
    "2028", // line separator
    "2029", // paragraph separator
    "061C", // Arabic letter mark
    "200B", // zero width space
    "2060", // word joiner
    "FEFF",
    "D800", // half of a surrogate pair
    "DC00",
  ];
  for (const hex of hidden) {
    const c = String.fromCharCode(parseInt(hex, 16));
    a.throws(() => RULES.description("a" + c + "b"), hex);
    a.deepEqual(
      yaml("a\\u" + hex + "b"),
      {
        notes: [
          "ui5-deploy.yaml: invalid configuration.app.description ignored",
        ],
      },
      hex,
    );
  }
  // Written as the character itself (a raw U+FEFF is outside the subset).
  a.equal(yaml("a b").found, undefined);
  a.equal(yaml("a​b").found, undefined);
  a.equal(yaml("a\u{e0041}b").found, undefined); // a tag character
  a.equal(yaml("\\uDC00\\uD800").found, undefined); // a pair the wrong way round
  // An ordinary description is as before.
  for (const x of [
    "Travel Expense Approval",
    "Reisekosten genehmigen (Österreich) – Übersicht",
    "Commandes d'achat nº 5 · façade",
    "出張経費の承認",
    "طلبات الشراء",
    "Orders 📦",
    "می\u200cخواهم", // zero width non-joiner, ordinary in Persian
    "Team 👩\u200d💻 ❤\ufe0f", // joiner and variation selector
    "Trans\u00adport", // soft hyphen
    "x".repeat(60),
    " padded ",
    "3rd party: orders & returns, 100% <new>",
  ]) {
    a.doesNotThrow(() => RULES.description(x), x);
    a.deepEqual(
      detect(task("app:\n  description: " + JSON.stringify(x))).found,
      { description: x },
      x,
    );
  }
  // A surrogate pair written as two escapes is one character.
  a.deepEqual(yaml("Orders \\uD83D\\uDCE6").found, {
    description: "Orders 📦",
  });

  // fdm.config.json has the same rule.
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "fdm-desc-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const load = (description) =>
    fs
      .writeFile(
        path.join(dir, "fdm.config.json"),
        JSON.stringify({ description }),
      )
      .then(() => loadConfig(dir));
  for (const hex of hidden) {
    const e = await load(
      "a" + String.fromCharCode(parseInt(hex, 16)) + "b",
    ).then(
      () => undefined,
      (x) => x,
    );
    a.ok(e, hex);
    a.match(e.message, /^Invalid description in fdm\.config\.json/);
  }
  a.equal(
    (await load("Orders 📦 für Österreich")).description,
    "Orders 📦 für Österreich",
  );
});

test("the line that names the proposals is logged only on a run that asks", () => {
  const { notes } = detect(SAMPLE.replace('"100"', '"1000"'));
  a.deepEqual(notes, [
    "ui5-deploy.yaml: invalid configuration.target.client ignored",
    "ui5-deploy.yaml: proposals read from target.url, app.name, app.package, app.description, app.transport",
  ]);
  a.deepEqual(logged(notes, true), notes);
  // A row button, Deploy after a preview, a retry: the target is reused.
  a.deepEqual(logged(notes, false), [
    "ui5-deploy.yaml: invalid configuration.target.client ignored",
  ]);
  const unread = detect("a: &x 1").notes;
  a.equal(unread.length, 1);
  a.deepEqual(logged(unread, false), unread);
  a.deepEqual(logged([], false), []);
});

test("readSmall: missing, folder, link, too large and readable files", async (t) => {
  const { readSmall, MAX_YAML_BYTES } = require("../out/yaml");
  const nfs = require("node:fs/promises"),
    npath = require("node:path");
  const dir = await nfs.mkdtemp(
    npath.join(require("node:os").tmpdir(), "fdm-"),
  );
  t.after(() => nfs.rm(dir, { recursive: true, force: true }));
  const at = (n) => npath.join(dir, n);
  a.equal(await readSmall(at("none")), "missing");
  a.equal(await readSmall(dir), "not a regular file");
  await nfs.symlink(dir, at("link"), "junction");
  a.equal(await readSmall(at("link")), "not a regular file");
  await nfs.writeFile(at("max"), "x".repeat(MAX_YAML_BYTES));
  a.equal((await readSmall(at("max"))).length, MAX_YAML_BYTES);
  await nfs.writeFile(at("big"), "x".repeat(MAX_YAML_BYTES + 1));
  a.equal(await readSmall(at("big")), "larger than 64 KiB");
});
