import { describe, expect, it } from "vitest";
import { lineAt, parseScript, retime } from "../gen/script";
import type { Speaker } from "../data/model";
import type { PluginContext, PluginEntityRef } from "@tau/plugins";
import { episodeStorage } from "../data/storage";

it("旧播客改用原文稳定键并保留完整元数据，删除原文和 Notebook 保留原键", async () => {
  const context = {
    app: {
      describe: async (refs: readonly PluginEntityRef[]) =>
        refs.map(ref =>
          ref.id === "999"
            ? { ref, status: "missing" as const }
            : { ref, status: "ok" as const, title: "原文", identity: "stable-source" }
        ),
    },
  } as Pick<PluginContext, "app">;
  const migrate = episodeStorage(context).migrate!;
  const input = {
    id: "old",
    key: "card:7",
    raw: '{"source":{"kind":"card","id":"7"},"audio":{"url":"/old/audio.wav"},"unknown":{"keep":true}}',
    version: 0,
    revision: "original",
  };
  expect(await migrate(input)).toEqual({
    key: "stable-source",
    value: {
      source: { kind: "card", id: "7" },
      audio: { url: "/old/audio.wav" },
      unknown: { keep: true },
    },
  });
  const deleted = await migrate({
    ...input,
    raw: '{"source":{"kind":"card","id":"999"},"unknown":7}',
  });
  expect(deleted).toEqual({ value: { source: { kind: "card", id: "999" }, unknown: 7 } });
  const notebook = await migrate({
    ...input,
    key: "notebook:7:uuid",
    raw: '{"source":{"kind":"notebook","id":"7"}}',
  });
  expect(notebook).toEqual({ value: { source: { kind: "notebook", id: "7" } } });
  await expect(migrate({ ...input, version: 2 })).rejects.toThrow();
});

const speakers: Speaker[] = [
  { name: "林舟", voiceId: "m", voiceName: "温润男声", tone: 2 },
  { name: "夏禾", voiceId: "f", voiceName: "明亮女声", tone: 5 },
];

describe("播客脚本解析", () => {
  it("取第一行标题，按说话人拆行，同一人连续发言合并，丢掉对不上的行", () => {
    const output = [
      "标题：《KV Cache 为什么快》",
      "",
      "林舟: 今天聊 KV Cache。",
      "**夏禾**：我一直以为它就是普通缓存。",
      "夏禾: 存点中间结果而已。",
      "旁白: 这一行没有对应的说话人",
      "随便一句不带冒号的话",
      "林舟：方向没错。",
    ].join("\n");
    const { title, lines } = parseScript(output, speakers);
    expect(title).toBe("KV Cache 为什么快");
    expect(lines.map(l => [l.speaker, l.text])).toEqual([
      [0, "今天聊 KV Cache。"],
      [1, "我一直以为它就是普通缓存。存点中间结果而已。"],
      [0, "方向没错。"],
    ]);
  });

  it("按每段实际时长重排起点，并能按时间找到当前句", () => {
    const { lines } = parseScript("林舟: 一\n夏禾: 二\n林舟: 三", speakers);
    const timed = retime(lines, [2.5, 4, 3]);
    expect(timed.map(l => [l.start, l.duration])).toEqual([
      [0, 2.5],
      [2.5, 4],
      [6.5, 3],
    ]);
    expect(lineAt(timed, 0)).toBe(0);
    expect(lineAt(timed, 3)).toBe(1);
    expect(lineAt(timed, 100)).toBe(2);
  });
});
