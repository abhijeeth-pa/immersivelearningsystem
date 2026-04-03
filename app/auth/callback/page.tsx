"use client"

import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { supabaseBrowser } from "@/lib/supabase/browser"

export default function AuthCallbackPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [error, setError] = useState("")

  useEffect(() => {
    let cancelled = false

    const run = async () => {
      const next = searchParams.get("next") || "/dashboard"
      const role = searchParams.get("role") || "student"

      try {
        const code = searchParams.get("code")
        if (code) {
          // PKCE flow: browser client has verifier and can exchange code successfully.
          const { error: exchangeError } = await supabaseBrowser.auth.exchangeCodeForSession(code)
          if (exchangeError) {
            throw exchangeError
          }
        }

        let {
          data: { session },
        } = await supabaseBrowser.auth.getSession()

        if (!session && window.location.hash.includes("access_token")) {
          // Fallback for implicit-style callbacks that come with hash tokens.
          const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""))
          const access_token = hash.get("access_token")
          const refresh_token = hash.get("refresh_token")
          if (access_token && refresh_token) {
            const { data, error: setSessionError } = await supabaseBrowser.auth.setSession({
              access_token,
              refresh_token,
            })
            if (setSessionError) {
              throw setSessionError
            }
            session = data.session
          }
        }

        if (!session) {
          throw new Error("No active session from OAuth callback.")
        }

        const res = await fetch("/api/auth/oauth-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accessToken: session.access_token,
            refreshToken: session.refresh_token,
            role,
          }),
        })

        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          throw new Error(data.error || "Failed to finalize OAuth session.")
        }

        if (!cancelled) {
          router.replace(next)
        }
      } catch (err) {
        if (!cancelled) {
          console.error("OAuth callback error:", err)
          setError(err instanceof Error ? err.message : "OAuth callback failed")
          router.replace("/login?error=oauth_failed")
        }
      }
    }

    run()
    return () => {
      cancelled = true
    }
  }, [router, searchParams])

  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center text-white">
      <div className="text-center">
        <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-sm text-gray-300">Finishing sign in...</p>
        {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
      </div>
    </div>
  )
}

