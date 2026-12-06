import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

export const { handlers, signIn, signOut, auth } = NextAuth({
  trustHost: true,
  providers: [Google],
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  callbacks: {
    jwt({ token, account, user }) {
      if (user?.id) {
        token.userId = user.id;
      } else if (account?.providerAccountId && !token.userId) {
        token.userId = account.providerAccountId;
      } else if (token.sub && !token.userId) {
        token.userId = token.sub;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id =
          (typeof token.userId === "string" && token.userId) ||
          token.sub ||
          "";
      }
      return session;
    },
  },
});
