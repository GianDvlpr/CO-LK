import { AiAssistantWorkspace } from "@/components/ai-chat/ai-assistant-workspace";
import { getAiModelOptions } from "@/modules/ai-chat/infrastructure/config";
import { requirePagePermission } from "@/modules/auth/application/page-authorization";

export default async function AiAssistantPage() {
  const user = await requirePagePermission("sales.read");
  return <AiAssistantWorkspace availableModels={getAiModelOptions(user.roles.includes("SUPERADMIN"))} />;
}
