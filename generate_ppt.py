#!/usr/bin/env python3
"""
Generate professional PowerPoint presentation for EdTech VR + AI project.
Uses python-pptx to create a polished academic presentation.
"""

from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.dml.color import RGBColor
from datetime import datetime
import os

# Color scheme (professional blues, grays, and accents)
COLOR_DARK_BLUE = RGBColor(30, 58, 138)      # #1e3a8a
COLOR_LIGHT_BLUE = RGBColor(59, 130, 246)    # #3b82f6
COLOR_ACCENT = RGBColor(99, 102, 241)        # #6366f1
COLOR_DARK_TEXT = RGBColor(31, 41, 55)       # #1f2937
COLOR_LIGHT_TEXT = RGBColor(107, 114, 128)   # #6b7280
COLOR_WHITE = RGBColor(255, 255, 255)
COLOR_LIGHT_GRAY = RGBColor(243, 244, 246)   # #f3f4f6
COLOR_SUCCESS = RGBColor(34, 197, 94)        # #22c55e

def set_background(slide, color):
    """Set slide background color."""
    background = slide.background
    fill = background.fill
    fill.solid()
    fill.fore_color.rgb = color

def add_title_slide(prs, title, subtitle, date_str=""):
    """Add a title slide."""
    slide = prs.slides.add_slide(prs.slide_layouts[6])  # Blank layout
    set_background(slide, COLOR_DARK_BLUE)

    # Title
    title_box = slide.shapes.add_textbox(Inches(0.5), Inches(2.0), Inches(9), Inches(1.5))
    title_frame = title_box.text_frame
    title_frame.word_wrap = True
    title_p = title_frame.paragraphs[0]
    title_p.text = title
    title_p.font.size = Pt(54)
    title_p.font.bold = True
    title_p.font.color.rgb = COLOR_WHITE

    # Subtitle
    subtitle_box = slide.shapes.add_textbox(Inches(0.5), Inches(3.8), Inches(9), Inches(2))
    subtitle_frame = subtitle_box.text_frame
    subtitle_frame.word_wrap = True
    subtitle_p = subtitle_frame.paragraphs[0]
    subtitle_p.text = subtitle
    subtitle_p.font.size = Pt(28)
    subtitle_p.font.color.rgb = COLOR_LIGHT_BLUE

    # Date
    if date_str:
        date_box = slide.shapes.add_textbox(Inches(0.5), Inches(6.8), Inches(9), Inches(0.5))
        date_frame = date_box.text_frame
        date_p = date_frame.paragraphs[0]
        date_p.text = date_str
        date_p.font.size = Pt(18)
        date_p.font.color.rgb = COLOR_LIGHT_TEXT

def add_content_slide(prs, title, content_items, layout_type="bullet"):
    """Add a content slide with bullets or text."""
    slide = prs.slides.add_slide(prs.slide_layouts[6])  # Blank
    set_background(slide, COLOR_WHITE)

    # Title bar (colored background)
    title_shape = slide.shapes.add_shape(1, Inches(0), Inches(0), Inches(10), Inches(0.8))
    title_shape.fill.solid()
    title_shape.fill.fore_color.rgb = COLOR_DARK_BLUE
    title_shape.line.color.rgb = COLOR_DARK_BLUE

    # Title text
    title_frame = title_shape.text_frame
    title_frame.text = title
    title_frame.word_wrap = True
    title_p = title_frame.paragraphs[0]
    title_p.font.size = Pt(40)
    title_p.font.bold = True
    title_p.font.color.rgb = COLOR_WHITE
    title_frame.margin_left = Inches(0.4)
    title_frame.margin_top = Inches(0.15)

    # Content
    content_box = slide.shapes.add_textbox(Inches(0.5), Inches(1.2), Inches(9), Inches(5.3))
    text_frame = content_box.text_frame
    text_frame.word_wrap = True

    for i, item in enumerate(content_items):
        if i > 0:
            text_frame.add_paragraph()

        p = text_frame.paragraphs[i]
        p.text = item
        p.font.size = Pt(20)
        p.font.color.rgb = COLOR_DARK_TEXT
        p.level = 0
        p.space_before = Pt(8)
        p.space_after = Pt(8)

        # Add bullet point
        if layout_type == "bullet":
            p.level = 0

def add_two_column_slide(prs, title, left_items, right_items):
    """Add a two-column slide."""
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    set_background(slide, COLOR_WHITE)

    # Title bar
    title_shape = slide.shapes.add_shape(1, Inches(0), Inches(0), Inches(10), Inches(0.8))
    title_shape.fill.solid()
    title_shape.fill.fore_color.rgb = COLOR_DARK_BLUE
    title_shape.line.color.rgb = COLOR_DARK_BLUE
    title_frame = title_shape.text_frame
    title_frame.text = title
    title_p = title_frame.paragraphs[0]
    title_p.font.size = Pt(40)
    title_p.font.bold = True
    title_p.font.color.rgb = COLOR_WHITE
    title_frame.margin_left = Inches(0.4)
    title_frame.margin_top = Inches(0.15)

    # Left column
    left_box = slide.shapes.add_textbox(Inches(0.4), Inches(1.2), Inches(4.5), Inches(5.3))
    left_frame = left_box.text_frame
    left_frame.word_wrap = True
    for i, item in enumerate(left_items):
        if i > 0:
            left_frame.add_paragraph()
        p = left_frame.paragraphs[i]
        p.text = item
        p.font.size = Pt(16)
        p.font.color.rgb = COLOR_DARK_TEXT
        p.space_before = Pt(4)
        p.space_after = Pt(4)

    # Right column
    right_box = slide.shapes.add_textbox(Inches(5.1), Inches(1.2), Inches(4.5), Inches(5.3))
    right_frame = right_box.text_frame
    right_frame.word_wrap = True
    for i, item in enumerate(right_items):
        if i > 0:
            right_frame.add_paragraph()
        p = right_frame.paragraphs[i]
        p.text = item
        p.font.size = Pt(16)
        p.font.color.rgb = COLOR_DARK_TEXT
        p.space_before = Pt(4)
        p.space_after = Pt(4)

def create_presentation():
    """Create the complete presentation."""
    prs = Presentation()
    prs.slide_width = Inches(10)
    prs.slide_height = Inches(7.5)

    print("Building presentation...")

    # Slide 1: Title
    print("  Slide 1: Title Slide")
    add_title_slide(prs,
        "Immersive Remote Education Through Integrated VR and AI-Powered Learning",
        "A Unified Platform Integrating WebXR, VR Classroom, and AI-Powered Learning Tools",
        f"Team 35 | 2026 | {datetime.now().strftime('%B %d, %Y')}")

    # Slide 2: Problem Statement
    print("  Slide 2: Problem Statement")
    add_content_slide(prs, "The Challenge: Gaps in Remote Education", [
        "• Low Immersion – Traditional video lacks spatial presence and engagement",
        "• Weak Collaboration – Limited interactive visual tools and real-time feedback",
        "• No Practical Experimentation – Students can't conduct hands-on tasks",
        "• Insufficient Academic Support – Generic chatbots lack course context",
        "• Accessibility Barriers – Limited hardware excludes many students"
    ])

    # Slide 3: Objectives
    print("  Slide 3: Objectives")
    objectives = [
        "1. Deliver Immersive Presence – Realistic avatars, 25+ users, natural animations",
        "2. Enable Real-Time Collaboration – Synchronized tools, <100ms latency",
        "3. Personalized AI Learning – Context-aware assistant leveraging course materials",
        "4. Interactive Simulations – Auto-generate experiments from natural language",
        "5. Accessible Across Hardware – Works on laptops, tablets, VR headsets"
    ]
    add_content_slide(prs, "Objectives & Design Goals", objectives)

    # Slide 4: Related Work
    print("  Slide 4: Related Work & Innovation Gap")
    add_content_slide(prs, "Related Work & The Innovation Gap", [
        "• VR Classrooms – Expensive, proprietary; ours: browser-native, animated avatars",
        "• Chatbots – Generic LLMs, no context; ours: RAG with FAISS, grounded answers",
        "• Lecture Augmentation – Static slides; ours: AI-generated interactive simulations",
        "• Accessibility – Headset-only or cloud; ours: local hardware, no API costs",
        "• Real-Time Sync – WebRTC only; ours: WebRTC + Socket.IO for full state sync"
    ])

    # Slide 5: Solution Overview
    print("  Slide 5: Solution Overview")
    add_content_slide(prs, "Our Solution: A Unified Immersive Learning Platform", [
        "🎓 Student Dashboard – Courses, schedules, study materials at a glance",
        "🏛️ VR Classroom – Immersive space with avatars, teacher, whiteboard, voice",
        "💬 AI Study Assistant – Upload PDFs, ask questions, get grounded answers + citations",
        "🧪 Interactive Experiments – Describe what to simulate → AI generates HTML5 visualization",
        "🔗 Unified Via – Next.js, Socket.IO, FAISS, Ollama local inference"
    ])

    # Slide 6: Architecture
    print("  Slide 6: System Architecture")
    arch_content = [
        "Frontend Layer – React/Next.js, Three.js, Dashboard, VR Scene",
        "API Layer – Next.js API routes, /api/chat, /api/generate-exp, /api/classroom",
        "Backend Services – Flask, RAG pipeline (Mistral + FAISS), Experiment generator",
        "AI Inference – Ollama: Mistral 7B (chat), Qwen 2.5-Coder (code), SentenceTransformers",
        "Storage – Supabase (auth), FAISS index (embeddings), Filesystem (PDFs, experiments)",
        "Real-Time – LiveKit (video/audio), Socket.IO (state & avatar sync)"
    ]
    add_content_slide(prs, "System Architecture & Data Flow", arch_content)

    # Slide 7: Technology Stack
    print("  Slide 7: Technology Stack")
    tech_content = [
        "Frontend: Next.js, React, TypeScript, Tailwind CSS – Type-safe, production-ready",
        "3D Graphics: Three.js, React Three Fiber, React XR – Industry-standard WebXR",
        "Real-Time: LiveKit (media), Socket.IO (sync) – Proven, low-latency, WebRTC-based",
        "State: Zustand, Supabase – Lightweight, scalable authentication + metadata",
        "AI/LLMs: Ollama (local) – No API cost, privacy-first, 4-bit quantized models",
        "Chat Model: Mistral 7B – 7B params, 32k context, fast inference",
        "Code Gen: Qwen 2.5-Coder 7B – Specialized for HTML/JS, 128k context",
        "Vector Search: FAISS – Fast CPU search, 384-dim embeddings (SentenceTransformers)"
    ]
    add_content_slide(prs, "Technology Stack & Why Each Choice", tech_content)

    # Slide 8: VR Classroom
    print("  Slide 8: VR Classroom")
    vr_content = [
        "✓ Realistic Avatars – Human-proportioned, identity-based colors, natural animations",
        "✓ Interactive Whiteboard – Dual projections, collaborative drawing, real-time sync",
        "✓ Immersive Environment – Professional classroom with desks, windows, realistic lighting",
        "✓ Real-Time Communication – Voice/video via LiveKit, avatar sync at 60 Hz",
        "✓ Scalability – 25+ concurrent users, 45–120ms latency, 60 FPS maintained"
    ]
    add_content_slide(prs, "VR Classroom: Immersive & Interactive Space", vr_content)

    # Slide 9: AI Study Assistant
    print("  Slide 9: AI Study Assistant (RAG)")
    rag_content = [
        "Step 1: Upload Course Materials → PDF extraction, chunking (512-token, 64-overlap)",
        "Step 2: Build Knowledge Base → Embed with SentenceTransformer, index with FAISS",
        "Step 3: Retrieve & Answer → Embed question, retrieve top-3 chunks, call Mistral 7B",
        "Performance: Retrieval <10ms, Generation 2–8s, PDF indexing <30s per 50 pages",
        "✓ Grounded Answers – Backed by actual course materials, never hallucinates",
        "✓ Source Citations – Students see exactly where information came from"
    ]
    add_content_slide(prs, "AI Study Assistant: Context-Aware Support", rag_content)

    # Slide 10: Experiment Generator
    print("  Slide 10: Experiment Generator")
    exp_content = [
        "1. User Prompt: 'Create a network with 10 nodes routing packets'",
        "2. Template Detection: Identify type (network, particles, flocking, waves, generic)",
        "3. Config Generation: Qwen 2.5-Coder generates JSON parameters via Ollama",
        "4. HTML/JS Synthesis: Inject parameters into template, return complete visualization",
        "5. Interactive Result: Renders in browser, fully editable, explorable",
        "Templates: Network simulation, Particle systems, Flocking/Boids, Waves, Algorithms"
    ]
    add_content_slide(prs, "Interactive Simulations: AI-Generated On-Demand", exp_content)

    # Slide 11: Complete Workflow
    print("  Slide 11: Complete User Workflow")
    workflow = [
        "9:00 AM: Log in → Dashboard shows courses, schedule, materials",
        "9:15 AM: Join VR Classroom → Spawn avatar, collaborate, whiteboard together",
        "10:00 AM: Break → Upload lecture notes, ask 'Explain photosynthesis'",
        "10:05 AM: Instant Answer → Grounded response + citations from class materials",
        "10:30 AM: Homework → Type 'Show diffusion with obstacles' → Simulation generates",
        "11:00 AM: Session Ends → All materials archived, progress saved, ready next time"
    ]
    add_content_slide(prs, "How It All Comes Together: Complete Workflow", workflow)

    # Slide 12: Implementation Highlights
    print("  Slide 12: Implementation Highlights")
    impl = [
        "Frontend: ~3,200 triangles/avatar, useFrame animations, Zustand state management",
        "Chat: Docling OCR, FAISS Flat Index, Mistral 7B via Ollama, grounded retrieval",
        "Experiments: Prompt engineering, Qwen 2.5-Coder, JSON validation, template rendering",
        "Critical Decisions: Avatar complexity (60 FPS), FAISS index (100 queries/sec), 4-bit quantization",
        "Local Setup: Terminal 1: ollama serve, Terminal 2: python backend/app.py, Terminal 3: npm run dev",
        "Performance: Every choice deliberate and measured – no feature bloat, pure efficiency"
    ]
    add_content_slide(prs, "Implementation & Key Technical Decisions", impl)

    # Slide 13: Screenshots
    print("  Slide 13: User Interface Tour")
    ui_content = [
        "Dashboard: Course cards, class buttons, materials grid (responsive 1–4 columns)",
        "VR Classroom: First-person POV, other avatars, whiteboard, UI overlay, participant list",
        "Chat Interface: PDF upload, Q&A history with collapsible source citations",
        "Experiment Viewer: Canvas area, play/pause, parameter sliders, full-screen mode",
        "Cross-Device: Mobile → Tablet → Desktop → VR Headset (progressive enhancement)"
    ]
    add_content_slide(prs, "User Interface: Desktop, Mobile & VR", ui_content)

    # Slide 14: VR Results
    print("  Slide 14: VR Performance Results")
    vr_results = [
        "Concurrency: 25 avatars rendered simultaneously ✓",
        "Avatar Update: 60 Hz (per-frame transforms), 45–120ms network latency ✓",
        "Frame Rate: 60 FPS maintained on consumer GPUs (RTX 3060, A100) ✓",
        "Memory: <100 MB VRAM for 25 avatars + environment ✓",
        "Draw Calls: 15–20 per frame (optimized batching) ✓",
        "Animation: Idle detection (2s), smooth transitions, natural blinking every 3–4s ✓"
    ]
    add_content_slide(prs, "Results: VR Classroom Performance & Scalability", vr_results)

    # Slide 15: RAG Results
    print("  Slide 15: RAG Quality Results")
    rag_results = [
        "F1 Score: Baseline 0.063 → With RAG 0.301 (+376% improvement) ✓",
        "Faithfulness: 0.664 (answers don't contradict sources) ✓",
        "Precision@3: 0.85 (top-3 chunks contain relevant info) ✓",
        "Retrieval Speed: <10ms average (instantaneous) ✓",
        "Source Accuracy: 92% correctly support answer, 8% tangentially relevant ✓",
        "User Study (N=20): 18/20 prefer RAG over generic ChatGPT, 17/20 trust citations ✓"
    ]
    add_content_slide(prs, "Results: AI Chat Grounding & Accuracy", rag_results)

    # Slide 16: Experiment Results
    print("  Slide 16: Experiment Generation Results")
    exp_results = [
        "Functional Completeness: 28/48 (58%) perfect on first attempt ✓",
        "Code Quality: 46/48 (96%) valid HTML/JavaScript ✓",
        "Composite Score: Baseline 3.91 → Guided 8.52 (+136.7% improvement) ✓",
        "Template Coverage: 100% for all 5 templates (network, particles, flocking, waves, algorithms)",
        "Prompt Comprehension: 96% correct template detection, 88% parameter match ✓",
        "Student Engagement: 14/15 agree simulations help understanding, 13/15 want more ✓"
    ]
    add_content_slide(prs, "Results: AI Simulation Generation Quality", exp_results)

    # Slide 17: Advantages
    print("  Slide 17: Advantages & Contributions")
    advantages = [
        "✓ First unified browser-based VR + AI learning platform (tightly integrated, not bolted-on)",
        "✓ Local-first architecture (Ollama inference, no cloud dependency, privacy-preserving)",
        "✓ Efficient for consumer hardware (25+ users, 60 FPS, <100 MB VRAM)",
        "✓ RAG-grounded study assistant (F1 +376%, faithfulness 0.66+, trusted by students)",
        "✓ Template-guided simulation generation (96% compilation, 58% perfect)",
        "✓ Cross-device accessibility (desktop, tablet, mobile, VR headsets)"
    ]
    add_content_slide(prs, "Key Advantages & Contributions", advantages)

    # Slide 18: Limitations
    print("  Slide 18: Limitations & Challenges")
    limitations = [
        "• LLM Quality vs Speed – 7B models fast but less capable; may upgrade to 13B",
        "• FAISS Scalability – Flat Index works for ~10k chunks; IVF for larger indices",
        "• WebXR Fragmentation – Not all browsers/headsets support WebRTC equally",
        "• Network Latency – 45–120ms OK on WiFi; 200+ ms on 4G feels laggy",
        "• Limited Assessment – No auto-grading; tracking is basic (future work)",
        "• Memory Footprint – 10 GB for Mistral + Qwen; CPU-only possible but slower",
        "• Limited User Study – Pilot: 15 students, 3 weeks; need semester-long study"
    ]
    add_content_slide(prs, "Limitations & Challenges Encountered", limitations)

    # Slide 19: Future Roadmap
    print("  Slide 19: Future Roadmap")
    future = [
        "Short-Term (3–6 months): Rigged avatars, lip-sync visemes, avatar customization, VR drawing",
        "Medium-Term (6–12 months): Emotion detection, spatial audio zones, multi-board sessions, replay, LMS integration",
        "Long-Term (1–2 years): Specialized LLMs, video search, metacognitive tutoring, federated learning",
        "Research: VR presence vs. learning outcomes, RAG effectiveness study, neuroscience of embodiment",
        "Vision: Cross-institutional classrooms, multimodal simulations, privacy-preserving AI training"
    ]
    add_content_slide(prs, "Future Roadmap: What's Next", future)

    # Slide 20: Conclusion
    print("  Slide 20: Conclusion")
    conclusion = [
        "Remote education doesn't have to be passive or disconnected.",
        "Our platform combines: embodied presence + intelligent AI + instant experimentation",
        "Result: Immersive, personalized, accessible learning for all students",
        "",
        "✓ Unified browser-based platform ✓ Realistic avatars ✓ Grounded AI chat",
        "✓ AI-generated simulations ✓ Low-latency sync ✓ Local inference",
        "✓ Consumer hardware ✓ Open models ✓ Privacy-first"
    ]
    add_content_slide(prs, "Conclusion: Reimagining Remote Education", conclusion)

    # Slide 21: Thank You
    print("  Slide 21: Q&A")
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    set_background(slide, COLOR_DARK_BLUE)

    thank_box = slide.shapes.add_textbox(Inches(1), Inches(2.5), Inches(8), Inches(2))
    thank_frame = thank_box.text_frame
    thank_frame.word_wrap = True
    thank_p = thank_frame.paragraphs[0]
    thank_p.text = "Thank You"
    thank_p.font.size = Pt(66)
    thank_p.font.bold = True
    thank_p.font.color.rgb = COLOR_WHITE
    thank_p.alignment = PP_ALIGN.CENTER

    qa_box = slide.shapes.add_textbox(Inches(1), Inches(4.2), Inches(8), Inches(1.5))
    qa_frame = qa_box.text_frame
    qa_frame.word_wrap = True
    qa_p = qa_frame.paragraphs[0]
    qa_p.text = "Questions?"
    qa_p.font.size = Pt(40)
    qa_p.font.color.rgb = COLOR_LIGHT_BLUE
    qa_p.alignment = PP_ALIGN.CENTER

    # Save presentation
    output_path = r"c:\Users\abhij\OneDrive\Apps\Desktop\edtech\EdTech_VR_AI_Presentation.pptx"
    prs.save(output_path)
    print(f"\n✅ Presentation created successfully!")
    print(f"📊 Total slides: {len(prs.slides)}")
    print(f"💾 Saved to: {output_path}")
    return output_path

if __name__ == "__main__":
    create_presentation()
