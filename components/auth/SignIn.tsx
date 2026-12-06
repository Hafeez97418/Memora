import { signInWithGoogle } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";

export default function SignIn() {
  return (
    <form
      action={async () => {
        "use server";
        await signInWithGoogle("/dashboard");
      }}
    >
      <Button type="submit" size="lg">
        Continue with Google
      </Button>
    </form>
  );
}
