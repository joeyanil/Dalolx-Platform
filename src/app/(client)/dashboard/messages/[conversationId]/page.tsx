import { notFound } from "next/navigation";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { getConversationHeader } from "@/server/messaging/get-conversation-header";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { MessageThread } from "@/components/messaging/MessageThread";
import { ConversationActionsMenu } from "@/components/messaging/ConversationActionsMenu";

export default async function ClientConversationPage({ params }: { params: Promise<{ conversationId: string }> }) {
  const { conversationId } = await params;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();

  const header = await getConversationHeader(supabase, conversationId, user.id);
  if (!header) notFound();

  const composerDisabledReason = header.archivedAt
    ? "This conversation has been archived."
    : header.viewerHasLeft
      ? "You left this conversation. Rejoin from the menu above to send messages."
      : undefined;

  return (
    <div className="flex h-[calc(100dvh-4rem-4rem)] flex-col gap-4 sm:h-[calc(100dvh-4rem)]">
      <PageHeader
        title={header.title}
        actions={
          <ConversationActionsMenu
            conversationId={conversationId}
            conversationType={header.type}
            archivedAt={header.archivedAt}
            viewerHasLeft={header.viewerHasLeft}
            counterpartId={header.counterpartId}
            viewerHasBlockedCounterpart={header.viewerHasBlockedCounterpart}
            isTeamSide={false}
          />
        }
      />
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border-subtle dark:border-border-subtle-dark">
        <MessageThread
          conversationId={conversationId}
          currentUserId={user.id}
          senders={header.senders}
          conversationType={header.type}
          composerDisabledReason={composerDisabledReason}
        />
      </div>
    </div>
  );
}
