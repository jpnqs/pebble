import { createAuthClient } from "better-auth/react";

/** Browser-side auth client. Same origin as the app, so no baseURL needed. */
export const authClient = createAuthClient();

export const { signIn, signUp, signOut, useSession } = authClient;
