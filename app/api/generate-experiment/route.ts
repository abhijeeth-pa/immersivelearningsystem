import { type NextRequest, NextResponse } from "next/server"

const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:5000"

async function retryWithBackoff(fn: () => Promise<Response>, maxRetries = 3): Promise<Response> {
  let lastError: Error | null = null

  for (let i = 0; i < maxRetries; i++) {
    try {
      const response = await fn()
      if (response.status !== 429 && response.status < 500) {
        return response
      }

      if (response.status === 429 || response.status >= 500) {
        const waitTime = Math.pow(2, i) * 1000 + Math.random() * 1000
        console.log(`[Generate Experiment] Retrying after ${waitTime}ms due to status ${response.status}`)
        await new Promise((resolve) => setTimeout(resolve, waitTime))
        continue
      }

      return response
    } catch (error) {
      console.log(`[Generate Experiment] Network error on attempt ${i + 1}:`, error)
      lastError = error instanceof Error ? error : new Error(String(error))

      if (i === maxRetries - 1) {
        throw lastError
      }

      const waitTime = Math.pow(2, i) * 1000 + Math.random() * 1000
      await new Promise((resolve) => setTimeout(resolve, waitTime))
    }
  }

  throw lastError || new Error("Max retries exceeded")
}

export async function POST(request: NextRequest) {
  try {
    const { title, description, files, prompt } = await request.json()

    // Construct prompt for backend
    const finalPrompt = prompt || `${title}. ${description}`

    if (!finalPrompt) {
      return NextResponse.json({ error: "Please provide a title, description, or prompt" }, { status: 400 })
    }

    console.log(`[Generate Experiment] Processing: ${finalPrompt.substring(0, 100)}...`)

    // Call backend experiment generation endpoint (full pipeline: config + HTML)
    const response = await retryWithBackoff(() =>
      fetch(`${BACKEND_URL}/experiments/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: finalPrompt,
          title: title || "Generated Experiment",
          description: description || "",
        }),
      }),
    )

    console.log(`[Generate Experiment] Backend response status: ${response.status}`)

    if (!response.ok) {
      const errorData = await response.text()
      console.error(`[Generate Experiment] Backend error (${response.status}):`, errorData)

      if (response.status === 503) {
        return NextResponse.json(
          {
            error: "Backend service unavailable",
            message: "Make sure Ollama is running and the backend server is started",
          },
          { status: 503 },
        )
      }

      return NextResponse.json(
        {
          error: `Generation failed (${response.status}). Please try again.`,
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
        },
        { status: 500 },
      )
    }

    const config = data.config || {}
    const html = data.html || ""

    // Create experiment object for frontend
    const experiment = {
      id: config.id || `exp-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      title: config.title || title || "Generated Experiment",
      description: config.description || description || "An AI-generated educational experiment",
      template: config.template || "generic",
      parameters: config.params || {},
      code: html,
      htmlCode: html,
      instructions: [
        "Open the experiment in VR viewer or fullscreen",
        "Use the interactive controls to adjust parameters",
        "Observe how the simulation responds to your changes",
        "Use this for educational purposes in the classroom",
      ],
    }

    return NextResponse.json(experiment)
  } catch (error) {
    console.error("[Generate Experiment] Error:", error)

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

    // Fallback: return a basic experiment structure
    const fallbackExperiment = {
      id: `exp-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      title: title || "Custom Experiment",
      description: description || "An AI-generated educational experiment",
      template: "generic",
      parameters: {},
      code: `<!DOCTYPE html>
<html>
<head><title>${title || "Experiment"}</title></head>
<body style="display:flex;align-items:center;justify-content:center;height:100vh;background:#f0f0f0;font-family:Arial;">
  <div style="text-align:center;">
    <h2>⚠️ Backend Service Unavailable</h2>
    <p>Please ensure Ollama is running and the Python backend is started.</p>
    <p style="color:#666;font-size:12px;">Backend Error: ${error instanceof Error ? error.message : String(error)}</p>
  </div>
</body>
</html>`,
      htmlCode: "",
      instructions: [
        "Start the backend service with: python backend/app.py",
        "Make sure Ollama is running: ollama serve",
        "Refresh and try again",
      ],
    }

    return NextResponse.json(fallbackExperiment, { status: 503 })
  }
}
