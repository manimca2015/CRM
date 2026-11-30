"use client"

import { magicLinkClient } from "better-auth/client/plugins"
import { createAuthClient } from "better-auth/react"

// No baseURL: requests go to the current origin, which is what keeps sign-in on
// the tenant's own (white-labeled) host.
export const authClient = createAuthClient({
  plugins: [magicLinkClient()],
})
