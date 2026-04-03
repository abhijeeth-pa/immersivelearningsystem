"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { BookOpen } from "lucide-react"

export default function SignupPage() {
  const [isLoading, setIsLoading] = useState(false)
  const router = useRouter()

  const handleAccessDashboard = () => {
    setIsLoading(true)
    router.push("/dashboard")
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-gray-900 dark:to-gray-800 flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex items-center justify-center gap-2 mb-4">
            <BookOpen className="h-8 w-8 text-blue-600" />
            <h1 className="text-2xl font-bold">EduTech VR</h1>
          </div>
          <CardTitle className="text-2xl">Get Started</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <p className="text-center text-gray-600 dark:text-gray-400">
            Registration system is temporarily disabled for testing.
          </p>

          <Button
            onClick={handleAccessDashboard}
            disabled={isLoading}
            className="w-full py-6 text-lg"
            size="lg"
          >
            {isLoading ? "Accessing..." : "Access Dashboard"}
          </Button>

          <p className="text-center text-xs text-gray-500 dark:text-gray-400">
            Click the button above to access the dashboard
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
