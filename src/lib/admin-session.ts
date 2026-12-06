import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./auth";
import { getRuntimeEnv, type RuntimeEnv } from "./env";

export async function isAuthenticatedRequest(env?: RuntimeEnv): Promise<boolean> {
  const runtimeEnv = env ?? (await getRuntimeEnv());
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token, runtimeEnv.SESSION_SECRET);
}
