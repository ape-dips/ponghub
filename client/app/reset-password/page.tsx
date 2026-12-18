import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PageWrapper from "@/components/PageWrapper";
import ResetPasswordPanel from "@/components/auth/ResetPasswordPanel";
import { isFeatureEnabled } from "@/lib/featureToggles";

export const metadata: Metadata = { title: "Reset Password | PongHub" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Where a password reset link lands (#357). Better Auth checks the link and
 * sends it here with ?token=, or with ?error=INVALID_TOKEN once it's used or
 * expired. Without either, it asks for a link. Not a league page, so it has no
 * twin under /league/<id>. 404 while the accounts toggle is off.
 */
export default async function ResetPasswordPage({ searchParams }: Props) {
  if (!isFeatureEnabled("accounts")) notFound();
  const { token, error } = await searchParams;
  const valid = typeof token === "string" && token !== "" && error === undefined ? token : null;
  return (
    <PageWrapper title="Reset Password" className="max-w-md">
      <ResetPasswordPanel token={valid} expired={error !== undefined} />
    </PageWrapper>
  );
}
