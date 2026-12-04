import type { JsonValue, PluginContext, PluginEntityRef, PluginStorageDefinition } from "@tau/plugins";

export async function episodeSourceIdentity(context: Pick<PluginContext, "app">, source: PluginEntityRef): Promise<string | null> {
  const [description] = await context.app.describe([source]);
  if (description?.status === "missing") return null;
  if (description?.status !== "ok" || !description.identity)
    throw new Error("请先授权读取播客原文，再准备播客资料");
  return description.identity;
}

export function episodeStorage(context: Pick<PluginContext, "app">): PluginStorageDefinition {
  return {
    version: 1,
    references: [{ path: ["source"], kind: "entity" }],
    resources: [{ path: "audio.url", kind: "audio" }],
    async migrate(input) {
      if (input.version !== 0) throw new Error("未知的播客资料版本，原值保留");
      const value: Record<string, JsonValue> = JSON.parse(input.raw, (_key, item) => {
        if (typeof item === "number" && Number.isInteger(item) && !Number.isSafeInteger(item))
          throw new Error("播客旧资料含超出精度的整数，原值保留");
        return item;
      });
      if (!value || typeof value !== "object" || Array.isArray(value))
        throw new Error("播客旧资料不是对象，原值保留");
      const source = value.source;
      if (!source || typeof source !== "object" || Array.isArray(source) ||
          typeof source.kind !== "string" || typeof source.id !== "string" ||
          !["card", "article", "document", "notebook"].includes(source.kind))
        throw new Error("播客旧原文引用无效，原值保留");
      // Notebook 每次生成一期，已有随机键不由来源派生。
      const key = source.kind === "notebook" ? null : await episodeSourceIdentity(context, source as unknown as PluginEntityRef);
      return { value, ...(key ? { key } : {}) };
    },
  };
}
