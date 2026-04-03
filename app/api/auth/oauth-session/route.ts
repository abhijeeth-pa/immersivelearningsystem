import { type NextRequest, NextResponse } from "next/server"
import { setAuthCookies } from "@/lib/auth-cookies"
import { createSupabaseServerClient } from "@/lib/supabase/server"

const validRoles = new Set(["student", "teacher", "admin"])

export async function POST(request: NextRequest) {
  try {
    const { accessToken, refreshToken, role } = await request.json()
    if (!accessToken || !refreshToken) {
      return NextResponse.json({ error: "Missing OAuth tokens" }, { status: 400 })
    }

    const supabase = createSupabaseServerClient()
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser(accessToken)

    if (userError || !user) {
      return NextResponse.json({ error: "Invalid OAuth session token" }, { status: 401 })
    }

    const safeRole = validRoles.has(role) ? role : null
    if (safeRole) {
      await supabase.from("profiles").upsert({
        id: user.id,
        email: user.email,
        full_name:
          (user.user_metadata?.full_name as string) ||
          (user.user_metadata?.name as string) ||
          user.email?.split("@")[0] ||
          "User",
        role: safeRole,
      })
    }

    const response = NextResponse.json({ success: true })
    setAuthCookies(response, accessToken, refreshToken)
    return response
  } catch (error) {
    console.error("OAuth session finalize error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

