export function hasApiKeySet(config: Record<string, any>) {
  const modelNameKeys = Object.keys(config).filter((key) =>
    key.endsWith("ModelName"),
  );
  const enabledProviders = modelNameKeys
    .map((key) => config[key])
    .map((p) => p.split(":")[0]);

  const apiKeys = config.apiKeys || {};

  // No providers enabled means user is using default model: anthropic
  if (enabledProviders.length === 0 && !apiKeys.anthropicApiKey) {
    return false;
  }

  if (
    (enabledProviders.includes("anthropic") && !apiKeys.anthropicApiKey) ||
    (enabledProviders.includes("openai") && !apiKeys.openaiApiKey) ||
    (enabledProviders.includes("google-genai") && !apiKeys.googleApiKey)
  ) {
    return false;
  }

  // Azure OpenAI check - requires API key, endpoint, AND deployment name
  if (
    enabledProviders.includes("azure-openai") &&
    (!apiKeys.azureOpenaiApiKey ||
      !apiKeys.azureOpenaiEndpoint ||
      !apiKeys.azureOpenaiDeploymentName)
  ) {
    return false;
  }

  // Azure Anthropic (AI Foundry) check - requires API key and endpoint
  if (
    enabledProviders.includes("azure-anthropic") &&
    (!apiKeys.azureAnthropicApiKey || !apiKeys.azureAnthropicEndpoint)
  ) {
    return false;
  }

  return true;
}
