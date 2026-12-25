import { getAuth } from "@/lib/auth";

// Hands sign-in requests (sessions, Google and GitHub return addresses) to
// the sign-in library.
function handle(request: Request) {
  return getAuth().handler(request);
}

export { handle as GET, handle as POST };
