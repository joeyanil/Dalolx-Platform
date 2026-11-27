import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { createServerSupabaseClient } from "@/server/supabase/server-client";
import { createAdminClient } from "@/server/supabase/admin-client";
import { listDirectMessageTargets } from "@/server/messaging/direct-targets";
import { NewMessageDialog } from "@/components/messaging/NewMessageDialog";
import { listConversationSummaries } from "@/server/messaging/list-conversations";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { ConversationList } from "@/components/messaging/ConversationList";
import { MessageSearch } from "@/components/messaging/MessageSearch";
import { EmptyState } from "@/components/foundations/EmptyState";

export default async function TeamMessagesPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const showAll = show === "all";
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  const conversations = user
    ? await listConversationSummaries(supabase, user.id, { includeLeft: showAll, includeArchived: showAll })
    : [];
  const targets = user ? await listDirectMessageTargets(createAdminClient(), user.id) : [];
  const titleById = Object.fromEntries(conversations.map((c) => [c.id, c.title]));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Messages"
        description={conversations.length === 0 ? "Conversations with clients and teammates will gather here." : "Replies from clients come first. Keep answers short and specific, they are read on phones."}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={showAll ? "/team/messages" : "/team/messages?show=all"}
              className="inline-flex min-h-[44px] cursor-pointer items-center text-body-sm font-semibold text-dash-accent hover:underline"
            >
              {showAll ? "Show active only" : "Show archived & left"}
            </Link>
            <NewMessageDialog targets={targets} basePath="/team/messages" />
          </div>
        }
      />
      <MessageSearch basePath="/team/messages" conversationTitles={titleById} />
      {conversations.length === 0 ? (
        <EmptyState icon={<MessageSquare className="h-6 w-6" />} title={showAll ? "No conversations" : "No conversations yet"} description="Each project you are assigned to has its own conversation with the client. Start a direct message to a teammate with the New message button." />
      ) : (
        <ConversationList conversations={conversations} basePath="/team/messages" />
      )}
    </div>
  );
}
