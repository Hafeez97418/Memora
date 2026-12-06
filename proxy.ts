export { auth as proxy } from "@/lib/auth/auth";

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw.js|images/).*)",
  ],
};
