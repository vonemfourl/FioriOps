// Run from an isolated copy of docs/demo. The extension never imports this file.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL(".", import.meta.url));
const guide = join(dir, "FioriOps-guide.mp4");
const slides = JSON.parse(fs.readFileSync(join(dir, "guide.json"), "utf8"));
const check = process.argv.includes("--check");
const out = resolve(check ? "guide-check" : "guide-narrated");
const ff = (...args) =>
  execFileSync(
    "ffmpeg",
    ["-loglevel", "error", "-nostdin", ...args.map(String)],
    { stdio: "inherit" },
  );
const probe = (file) =>
  Number(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "csv=p=0",
      file,
    ]),
  );
const stamp = (t) =>
  new Date(t * 1000).toISOString().slice(11, 23).replace(".", ",");
const voice = process.env.ELEVENLABS_VOICE_ID || "cgSgspJ2msm6clMCkdW9";
if (
  !check &&
  (!process.argv.includes("--speak") || !process.env.ELEVENLABS_API_KEY)
) {
  console.log(
    "Use --check for an offline test. Set ELEVENLABS_API_KEY privately and use --speak to spend credits on the guide.",
  );
  process.exit(1);
}
if (Math.abs(probe(guide) - slides.at(-1).end) > 0.1)
  throw Error("Guide and timing file differ");
if (fs.existsSync(out))
  throw Error("Move the previous output folder before running again: " + out);
const rows = check
  ? [slides[0], slides[Math.floor(slides.length / 2)], slides.at(-1)]
  : slides;
const spoken = check
  ? null
  : await (
      await import("@chapterdev/product-demo-agent-toolkit")
    ).speakLines(
      rows.map((r) => r.words),
      { provider: "elevenlabs", voice, model: "eleven_multilingual_v2" },
    );
fs.mkdirSync(out);
const frames = [],
  audio = [],
  chapters = [],
  captions = [];
let at = 0,
  previous;
for (const [i, row] of rows.entries()) {
  const wav = i + ".wav",
    picture = i + ".png";
  const line = spoken?.get(row.words);
  const length = check
    ? 2
    : Math.max(row.end - row.at, Math.ceil(probe(line.file) + 0.6));
  ff("-ss", row.at + 0.5, "-i", guide, "-frames:v", 1, join(out, picture));
  const source = check
    ? ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono"]
    : ["-i", line.file];
  ff(
    ...source,
    "-af",
    "adelay=200:all=1,apad",
    "-t",
    length,
    "-ar",
    44100,
    "-ac",
    1,
    join(out, wav),
  );
  frames.push("file '" + picture + "'", "duration " + length);
  audio.push("file '" + wav + "'");
  if (row.chapter !== previous)
    chapters.push(stamp(at).slice(3, 8) + " " + row.chapter);
  previous = row.chapter;
  captions.push(
    i +
      1 +
      "\n" +
      stamp(at) +
      " --> " +
      stamp(at + length) +
      "\n" +
      row.words +
      "\n",
  );
  at += length;
}
frames.push("file '" + (rows.length - 1) + ".png'");
for (const [name, data] of Object.entries({
  "video.txt": frames,
  "audio.txt": audio,
  "chapters.txt": chapters,
  "guide.srt": captions,
}))
  fs.writeFileSync(join(out, name), data.join("\n") + "\n");
ff(
  "-f",
  "concat",
  "-i",
  join(out, "video.txt"),
  "-f",
  "concat",
  "-i",
  join(out, "audio.txt"),
  "-t",
  at,
  "-vf",
  "fps=24,format=yuv420p",
  "-c:v",
  "libx264",
  "-preset",
  "veryfast",
  "-crf",
  17,
  "-c:a",
  "aac",
  "-b:a",
  "160k",
  "-movflags",
  "+faststart",
  join(out, "guide.mp4"),
);
console.log(join(out, "guide.mp4"));
