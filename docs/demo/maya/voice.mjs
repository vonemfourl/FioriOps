// Keep the real screen recording intact. Fit each spoken line into its own action.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { speakLines } from "@chapterdev/product-demo-agent-toolkit";

const scenes = JSON.parse(fs.readFileSync("story.json", "utf8"));
const clock = (t) =>
  new Date(t * 1000).toISOString().slice(11, 23).replace(".", ",");
const ff = (...args) =>
  execFileSync(
    "ffmpeg",
    ["-nostdin", "-loglevel", "error", ...args.map(String)],
    { stdio: "inherit" },
  );
const duration = (f) =>
  Number(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "csv=p=0",
      f,
    ]),
  );
const end = scenes.at(-1).end;
if (
  Math.abs(duration("live.mp4") - end) > 0.1 ||
  scenes.some((s, i) => s.at !== (scenes[i - 1]?.end ?? 0) || s.end <= s.at)
)
  throw Error("Screen recording and narration timings differ");
const check = process.argv.includes("--check");
if (
  !check &&
  (!process.argv.includes("--speak") || !process.env.ELEVENLABS_API_KEY)
)
  throw Error("Choose --check or supply ElevenLabs credentials with --speak");
const lines = check
  ? null
  : await speakLines(
      scenes.map((s) => s.words),
      {
        provider: "elevenlabs",
        voice: process.env.ELEVENLABS_VOICE_ID || "cgSgspJ2msm6clMCkdW9",
        model: "eleven_multilingual_v2",
      },
    );
const dir = check ? "offline" : "guide-narrated";
fs.mkdirSync(dir);
const audio = [],
  subs = [],
  chapters = [];
for (const [i, scene] of scenes.entries()) {
  const { at, end, words, chapter } = scene;
  if (scenes[i - 1]?.chapter !== chapter)
    chapters.push(clock(at).slice(3, 8) + " " + chapter);
  const n = end - at,
    file = lines?.get(words)?.file;
  const input = check
    ? ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono"]
    : ["-i", file];
  const tempo = check ? 1 : Math.max(1, duration(file) / (n - 0.55));
  console.log("Scene", i + 1, "tempo", tempo.toFixed(2));
  ff(
    ...input,
    "-af",
    "atempo=" + tempo + ",adelay=160:all=1,apad",
    "-t",
    n,
    "-ar",
    44100,
    "-ac",
    1,
    dir + "/" + i + ".wav",
  );
  audio.push("file '" + i + ".wav'");
  const tokens = words.split(" ");
  const split = Math.round(tokens.length / 2);
  const parts = [tokens.slice(0, split), tokens.slice(split)];
  for (const [j, part] of parts.entries()) {
    let text = "",
      len = 0;
    for (const token of part) {
      if (len + token.length > 42) {
        text += "\n";
        len = 0;
      }
      text += (len ? " " : "") + token;
      len += token.length + 1;
    }
    subs.push(
      [
        subs.length + 1,
        clock(at + (j * n) / 2) + " --> " + clock(at + ((j + 1) * n) / 2),
        text,
      ].join("\n"),
    );
  }
}
fs.writeFileSync(dir + "/guide.srt", subs.join("\n\n") + "\n");
fs.writeFileSync(dir + "/chapters.txt", chapters.join("\n") + "\n");
fs.writeFileSync(dir + "/audio.txt", audio.join("\n") + "\n");
ff(
  "-i",
  "live.mp4",
  "-f",
  "concat",
  "-i",
  dir + "/audio.txt",
  "-map",
  "0:v:0",
  "-map",
  "1:a:0",
  "-c:v",
  "copy",
  "-c:a",
  "aac",
  "-b:a",
  "160k",
  "-movflags",
  "+faststart",
  dir + "/guide.mp4",
);
if (Math.abs(duration(dir + "/guide.mp4") - end) > 0.1)
  throw Error("Unexpected video length");
