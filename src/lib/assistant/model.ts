import "server-only";
import { createAmazonBedrock } from "@ai-sdk/amazon-bedrock";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createAzure } from "@ai-sdk/azure";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { readSecret } from "@/lib/secrets";
import type { AssistantSettings } from "@/lib/settings/definitions";
import { getSettings } from "@/lib/settings/service";

/**
 * The built-in chat is provider-neutral: the site owner picks an AI
 * service and brings their own account. The site talks to that service
 * directly. Adding a service means adding one case here and one option in
 * the settings.
 */

const NVIDIA_ADDRESS = "https://integrate.api.nvidia.com/v1";

export const PROVIDER_LABELS: Record<AssistantSettings["provider"], string> = {
  none: "None",
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google",
  bedrock: "Amazon Bedrock",
  azure: "Microsoft Azure OpenAI",
  nvidia: "NVIDIA",
  compatible: "another service",
};

export type AssistantModel =
  | { ready: true; model: LanguageModel; label: string }
  | { ready: false; problem: string };

function webAddress(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? value.replace(/\/$/, "") : null;
  } catch {
    return null;
  }
}

export async function getAssistantModel(): Promise<AssistantModel> {
  const settings = await getSettings("assistant");
  if (settings.provider === "none") return { ready: false, problem: "The built-in chat has not been set up yet." };
  const model = settings.model.trim();
  if (!model) return { ready: false, problem: "The built-in chat needs a model name in its settings." };
  const apiKey = await readSecret("ai_api_key");
  const label = `${PROVIDER_LABELS[settings.provider]}, ${model}`;
  const needKey = (): AssistantModel => ({ ready: false, problem: "The built-in chat needs a key for its AI service." });

  switch (settings.provider) {
    case "openai":
      return apiKey ? { ready: true, label, model: createOpenAI({ apiKey })(model) } : needKey();
    case "anthropic":
      return apiKey ? { ready: true, label, model: createAnthropic({ apiKey })(model) } : needKey();
    case "google":
      return apiKey ? { ready: true, label, model: createGoogleGenerativeAI({ apiKey })(model) } : needKey();
    case "bedrock": {
      const region = settings.region.trim();
      if (!region) return { ready: false, problem: "Amazon Bedrock needs a region in the built-in chat settings." };
      const secretAccessKey = await readSecret("ai_secret_access_key");
      const accessKeyId = settings.accessKeyId.trim();
      // With no keys entered, the server's own Amazon role is used.
      const provider =
        accessKeyId && secretAccessKey
          ? createAmazonBedrock({ region, accessKeyId, secretAccessKey })
          : apiKey
            ? createAmazonBedrock({ region, apiKey })
            : createAmazonBedrock({ region });
      return { ready: true, label, model: provider(model) };
    }
    case "azure": {
      const baseURL = webAddress(settings.baseUrl);
      if (!baseURL) return { ready: false, problem: "Azure needs its service address in the built-in chat settings." };
      return apiKey ? { ready: true, label, model: createAzure({ baseURL, apiKey })(model) } : needKey();
    }
    case "nvidia":
      return apiKey
        ? { ready: true, label, model: createOpenAICompatible({ name: "nvidia", baseURL: NVIDIA_ADDRESS, apiKey })(model) }
        : needKey();
    case "compatible": {
      const baseURL = webAddress(settings.baseUrl);
      if (!baseURL) return { ready: false, problem: "This service needs its address in the built-in chat settings." };
      // Some services on a private network need no key.
      return {
        ready: true,
        label,
        model: createOpenAICompatible({ name: "compatible", baseURL, ...(apiKey ? { apiKey } : {}) })(model),
      };
    }
  }
}
