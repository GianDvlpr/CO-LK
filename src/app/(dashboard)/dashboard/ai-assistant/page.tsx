import { AiAssistantWorkspace } from "@/components/ai-chat/ai-assistant-workspace";
import { getAiProviderAvailability } from "@/modules/ai-chat/infrastructure/config";
import { requirePagePermission } from "@/modules/auth/application/page-authorization";

export default async function AiAssistantPage() {
  await requirePagePermission("sales.read");
  return <AiAssistantWorkspace availableProviders={getAiProviderAvailability()} />;
}
