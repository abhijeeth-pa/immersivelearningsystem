import { type NextRequest, NextResponse } from "next/server"

const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:5000"

async function retryWithBackoff(fn: () => Promise<Response>, maxRetries = 3): Promise<Response> {
  let lastError: Error | null = null

  for (let i = 0; i < maxRetries; i++) {
    try {
      console.log(`[Chat API] Attempt ${i + 1}/${maxRetries}`)
      const response = await fn()
      console.log(`[Chat API] Response status: ${response.status}`)

      if (response.ok || (response.status >= 400 && response.status < 500 && response.status !== 429)) {
        return response
      }

      if (response.status === 429 || response.status >= 500) {
        const waitTime = Math.pow(2, i) * 1000 + Math.random() * 1000
        console.log(`[Chat API] Retrying after ${waitTime}ms due to status ${response.status}`)
        await new Promise((resolve) => setTimeout(resolve, waitTime))
        continue
      }

      return response
    } catch (error) {
      console.log(`[Chat API] Network error on attempt ${i + 1}:`, error)
      lastError = error instanceof Error ? error : new Error(String(error))

      if (i === maxRetries - 1) {
        throw lastError
      }

      const waitTime = Math.pow(2, i) * 1000 + Math.random() * 1000
      console.log(`[Chat API] Retrying after ${waitTime}ms due to network error`)
      await new Promise((resolve) => setTimeout(resolve, waitTime))
    }
  }

  throw lastError || new Error("Max retries exceeded")
}

export async function POST(request: NextRequest) {
  try {
    const { question, context, responseMode } = await request.json()

    if (!question) {
      return NextResponse.json({ error: "Question is required" }, { status: 400 })
    }

    console.log(`[Chat API] Processing question: ${question.substring(0, 100)}...`)

    // Call backend RAG service
    const response = await retryWithBackoff(() =>
      fetch(`${BACKEND_URL}/chat/ask`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ question }),
      }),
    )

    console.log(`[Chat API] Backend response status: ${response.status}`)

    if (!response.ok) {
      const errorData = await response.text()
      console.error(`[Chat API] Backend error (${response.status}):`, errorData)

      if (response.status === 503) {
        return NextResponse.json(
          {
            error: "Backend service unavailable",
            message: "Make sure Ollama is running and the backend server is started: python backend/app.py",
          },
          { status: 503 },
        )
      }

      return NextResponse.json(
        {
          error: `Backend error (${response.status}). Please try again.`,
          details: errorData,
        },
        { status: response.status },
      )
    }

    const data = await response.json()

    if (data.error) {
      return NextResponse.json(
        {
          error: data.error,
          message: data.message || "RAG pipeline error",
        },
        { status: 500 },
      )
    }

    const answer = data.answer || ""
    const sources = data.sources || []

    return NextResponse.json({ answer, sources, chunks_retrieved: data.chunks_retrieved })
  } catch (error) {
    console.error("[Chat API] Error:", error)

    if (error instanceof Error) {
      if (error.message.includes("ECONNREFUSED") || error.message.includes("fetch")) {
        return NextResponse.json(
          {
            error: "Cannot connect to backend service",
            message: "Start the backend: cd backend && python app.py",
          },
          { status: 503 },
        )
      }
    }

    return NextResponse.json(
      {
        error: "Internal server error. Please try again.",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    )
  }
}
