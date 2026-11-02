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

export default async function ClientMessagesPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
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
        actions={
          <div className="flex items-center gap-4">
          <Link
            href={showAll ? "/dashboard/messages" : "/dashboard/messages?show=all"}
            className="text-body-sm font-medium text-accent-text hover:underline dark:text-accent-text-dark"
          >
            {showAll ? "Show active only" : "Show archived & left"}
          </Link>
            <NewMessageDialog targets={targets} basePath="/dashboard/messages" />
          </div>
        }
      />
      <MessageSearch basePath="/dashboard/messages" conversationTitles={titleById} />
      {conversations.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="h-6 w-6" />}
          title={showAll ? "No conversations" : "No conversations yet"}
          description="Once your project is underway, you'll be able to message the team here."
        />
      ) : (
        <ConversationList conversations={conversations} basePath="/dashboard/messages" />
      )}
    </div>
  );
}
