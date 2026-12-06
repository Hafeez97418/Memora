import { auth } from "./auth";

export interface AuthenticatedUser {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
}

/**
 * Reads the verified Auth.js session on the server.
 * Never trusts client-provided user identifiers.
 */
export async function getServerAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const session = await auth();
  const user = session?.user;

  if (!user || !user.id) {
    return null;
  }

  return {
    id: user.id,
    name: user.name ?? null,
    email: user.email ?? null,
    image: user.image ?? null,
  };
}

export class UnauthenticatedError extends Error {
  readonly statusCode = 401;

  constructor(message = "Authentication required.") {
    super(message);
    this.name = "UnauthenticatedError";
  }
}

/**
 * Enforces an authenticated Auth.js session for server-side operations.
 */
export async function requireAuthenticatedUser(): Promise<AuthenticatedUser> {
  const user = await getServerAuthenticatedUser();
  if (!user) {
    throw new UnauthenticatedError();
  }
  return user;
}
