import type { Metadata } from "next";
import AdminDashboard from "@/components/AdminDashboard";
import { isAuthenticatedRequest } from "@/lib/admin-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const authenticated = await isAuthenticatedRequest();
  return <AdminDashboard initialAuthenticated={authenticated} />;
}
