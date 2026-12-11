import "server-only";
/**
 * Per-user AI configuration (bring your own Anthropic key). Server-only reads, never a server action:
 * the decrypted key must not leave the server.
 */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { aiSettings } from "@/db/schema";
import { env } from "@/env";
import { DEFAULT_MODELS, isModelChoice, type AiModelChoice } from "@/lib/ai/models";
import { openSecret, sealSecret } from "@/lib/secret";

export type AiConfig = {
  apiKey: string | null;
  quickAddEnabled: boolean;
  quickAddModel: AiModelChoice;
  meetingsModel: AiModelChoice;
  tasksModel: AiModelChoice;
  projectsModel: AiModelChoice;
  chatModel: AiModelChoice;
};

/** What the settings page may show: never the key itself. */
export type AiSettingsView = {
  hasKey: boolean;
  keyHint: string | null;
  quickAddEnabled: boolean;
  quickAddModel: AiModelChoice;
  meetingsModel: AiModelChoice;
  tasksModel: AiModelChoice;
  projectsModel: AiModelChoice;
  chatModel: AiModelChoice;
};

const model = (value: string | undefined, fallback: AiModelChoice) => (value && isModelChoice(value) ? value : fallback);

const models = (r: Awaited<ReturnType<typeof row>>) => ({
  quickAddModel: model(r?.quickAddModel, DEFAULT_MODELS.quickAdd),
  meetingsModel: model(r?.meetingsModel, DEFAULT_MODELS.meetings),
  tasksModel: model(r?.tasksModel, DEFAULT_MODELS.tasks),
  projectsModel: model(r?.projectsModel, DEFAULT_MODELS.projects),
  chatModel: model(r?.chatModel, DEFAULT_MODELS.chat),
});

async function row(userId: string) {
  return (await db.query.aiSettings.findFirst({ where: eq(aiSettings.userId, userId) })) ?? null;
}

export async function getAiConfig(userId: string): Promise<AiConfig> {
  const r = await row(userId);
  return {
    apiKey: r?.apiKeyEnc ? openSecret(r.apiKeyEnc, env.BETTER_AUTH_SECRET) : null,
    quickAddEnabled: r?.quickAddEnabled ?? true,
    ...models(r),
  };
}

export async function getAiSettingsView(userId: string): Promise<AiSettingsView> {
  const r = await row(userId);
  // A key sealed with an older app secret can't be used: treat it as missing.
  const usable = Boolean(r?.apiKeyEnc && openSecret(r.apiKeyEnc, env.BETTER_AUTH_SECRET));
  return {
    hasKey: usable,
    keyHint: usable ? (r?.apiKeyHint ?? null) : null,
    quickAddEnabled: r?.quickAddEnabled ?? true,
    ...models(r),
  };
}

export async function writeAiSettings(
  userId: string,
  patch: Partial<{
    apiKey: string | null;
    quickAddEnabled: boolean;
    quickAddModel: AiModelChoice;
    meetingsModel: AiModelChoice;
    tasksModel: AiModelChoice;
    projectsModel: AiModelChoice;
    chatModel: AiModelChoice;
  }>,
) {
  const { apiKey, ...rest } = patch;
  const values = {
    ...rest,
    ...(apiKey !== undefined && {
      apiKeyEnc: apiKey ? sealSecret(apiKey, env.BETTER_AUTH_SECRET) : null,
      apiKeyHint: apiKey ? apiKey.slice(-4) : null,
    }),
  };
  if (Object.keys(values).length === 0) return;
  await db
    .insert(aiSettings)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: aiSettings.userId, set: values });
}

/** Whether the user saved a key (cheap: no decryption). For showing AI buttons. */
export async function hasAiKey(userId: string) {
  const r = await db
    .select({ enc: aiSettings.apiKeyEnc })
    .from(aiSettings)
    .where(eq(aiSettings.userId, userId))
    .limit(1);
  return Boolean(r[0]?.enc);
}
