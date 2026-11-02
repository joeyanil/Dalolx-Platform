import { RegisterForm } from "@/components/auth/RegisterForm";
import { getPublishedAccountLegalDocs } from "@/server/legal/legal-acceptance";

// Per-request: the checkbox must show whatever is published NOW (the exact versions are what get recorded).
export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  return <RegisterForm legalDocs={await getPublishedAccountLegalDocs()} />;
}
