#!/usr/bin/env python3
"""
Create EdTech presentation using template structure as base.
"""
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN
from pptx.dml.color import RGBColor
from copy import deepcopy

template_path = r"c:/Users/abhij/OneDrive/Apps/Desktop/edtech/Major Project PPT-template.pptx"
template_prs = Presentation(template_path)

prs = Presentation()
prs.slide_width = template_prs.slide_width
prs.slide_height = template_prs.slide_height

def copy_slide_and_modify(template_slide, prs, title_text=None, content_text=None):
    """Copy template slide layout and modify text."""
    blank_layout = prs.slide_layouts[6]
    new_slide = prs.slides.add_slide(blank_layout)

    for shape in template_slide.shapes:
        el = shape.element
        newel = deepcopy(el)
        new_slide.shapes._spTree.insert_element_before(newel, 'p:extLst')

    # Replace title
    if title_text:
        for shape in new_slide.shapes:
            if hasattr(shape, "text"):
                if shape.text.strip() in ["Abstract", "Introduction", "Existing System", "Proposed Model",
                                         "Specifications of data set", "Proposed model results",
                                         "Comparision between existing model and proposed model",
                                         "Project Mapping to Sustainable Development Goals(SDGs)",
                                         "Conclusion", "Future directions"]:
                    shape.text = title_text
                    break

    # Replace content
    if content_text:
        for shape in new_slide.shapes:
            if hasattr(shape, "text_frame"):
                if len(shape.text.strip()) > 50 and "DEPARTMENT" not in shape.text and shape.text.count("\n") > 0:
                    shape.text = content_text
                    break

    return new_slide

print("Creating template-based presentation...")

# Slide 1: Title (copy template title)
print("  Slide 1: Title Slide")
slide1 = copy_slide_and_modify(template_prs.slides[0], prs)
for shape in slide1.shapes:
    if hasattr(shape, "text"):
        if "Anomaly Detection" in shape.text and len(shape.text) > 50:
            shape.text = "Immersive Remote Education Through Integrated Virtual Reality and AI-Powered Learning Environments"
        elif "22CSMPW" in shape.text:
            shape.text = "BATCH: Team 35"

# Slide 2: Outlines
print("  Slide 2: Outlines")
slide2 = copy_slide_and_modify(template_prs.slides[1], prs,
    title_text="Outlines",
    content_text="Problem Statement\nObjectives\nRelated Work\nProposed Solution\nSystem Architecture\nTechnology Stack\nImplementation\nResults & Evaluation\nLimitations\nFuture Directions\nConclusions")

# Slide 3: Problem Statement
print("  Slide 3: Problem Statement")
slide3 = copy_slide_and_modify(template_prs.slides[2], prs,
    title_text="Problem Statement",
    content_text="Remote education challenges:\n\n• Low Immersion - Video conferencing lacks spatial presence and embodiment\n\n• Weak Collaboration - Limited interactive tools for real-time feedback\n\n• No Hands-On Learning - Students cannot conduct practical experiments\n\n• Poor Academic Support - Generic chatbots without course context\n\n• Hardware Barriers - VR expensive and inaccessible to many")

# Slide 4: Objectives
print("  Slide 4: Objectives & Goals")
slide4 = copy_slide_and_modify(template_prs.slides[3], prs,
    title_text="Objectives & Design Goals",
    content_text="1. Create Immersive VR Classroom\n   - 25+ concurrent users at 60 FPS with realistic avatars\n\n2. Build Context-Aware AI Study Assistant\n   - RAG-grounded for accuracy and source citations\n\n3. Generate Interactive Simulations\n   - On-demand from natural language requests\n\n4. Real-Time Synchronization\n   - <100ms latency, full-state sync across users\n\n5. Consumer Hardware Accessibility\n   - Works on laptops, tablets, and VR headsets")

# Slide 5: Related Work
print("  Slide 5: Related Work")
slide5 = copy_slide_and_modify(template_prs.slides[4], prs,
    title_text="Related Work & Innovation Gap",
    content_text="Existing VR Classrooms: Expensive, proprietary, desktop-only\n\nExisting Chatbots: Generic LLMs, no course context, hallucinations\n\nExisting Lecture Tools: Static slides, no interactivity\n\nOur Innovation:\n• Browser-native (no installation)\n• Animated avatars (realistic presence)\n• RAG-grounded chat (trustworthy)\n• Local AI (Ollama, no API costs)\n• Open-source foundation")

# Slide 6: Proposed Solution
print("  Slide 6: Proposed Solution")
slide6 = copy_slide_and_modify(template_prs.slides[5], prs,
    title_text="Proposed Solution Overview",
    content_text="Unified Platform with 4 Core Modules:\n\n1. AI Study Assistant - Upload PDFs, get RAG-grounded answers\n\n2. VR Classroom - Realistic avatars, whiteboard, voice/video\n\n3. Interactive Experiments - AI-generated HTML5 simulations\n\n4. Dashboard - Courses, materials, schedule, progress\n\nAll connected via real-time sync (Socket.IO) + local AI (Ollama)")

# Slide 7: Architecture
print("  Slide 7: System Architecture")
slide7 = copy_slide_and_modify(template_prs.slides[6], prs,
    title_text="System Architecture",
    content_text="Frontend: Next.js + React + Three.js for VR rendering\n\nAPI Layer: Next.js routes (/api/chat, /api/classroom)\n\nBackend: Python Flask with AI microservices\n\nAI Inference: Ollama (Mistral 7B for chat, Qwen 2.5-Coder for code generation)\n\nDatabase: Supabase (auth) + FAISS (vector search) + Local storage (experiments)\n\nReal-Time: LiveKit (voice/video) + Socket.IO (avatar sync)")

# Slide 8: Technology Stack
print("  Slide 8: Technology Stack & Rationale")
slide8 = copy_slide_and_modify(template_prs.slides[7], prs,
    title_text="Technology Stack & Why Each Choice",
    content_text="Next.js/TypeScript: Type-safe, production-ready, API routes integrated\n\nThree.js + React XR: Industry WebXR standard, proven performance\n\nOllama Local: No API costs, privacy-first, offline capability\n\nMistral 7B: Fast capable LLM (32k context, good speed/quality tradeoff)\n\nQwen 2.5-Coder: Specialized for code generation (HTML5/JS)\n\nFAISS: Ultra-fast vector search, CPU-efficient for classroom scale\n\nLiveKit: Proven low-latency WebRTC, enterprise-tested")

# Slide 9: Architecture Diagram
print("  Slide 9: Complete Platform Data Flow")
slide9 = copy_slide_and_modify(template_prs.slides[8], prs,
    title_text="Complete Platform Architecture Diagram",
    content_text="[VISUALIZE: Data flow showing]\n\nUser -> Dashboard -> VR/Chat/Experiments\n↓\nNext.js API -> Flask Backend\n↓\nOllama (Mistral/Qwen) + FAISS + LiveKit\n↓\nResults -> All Users (Socket.IO sync)")

# Slide 10: Implementation
print("  Slide 10: Implementation Highlights")
slide10 = copy_slide_and_modify(template_prs.slides[9], prs,
    title_text="Implementation Highlights",
    content_text="Avatar Rendering: ~3,200 triangles per user, smooth 60 FPS\n\nRAG Pipeline: Docling OCR + SentenceTransformer + FAISS + Mistral\n\nChat Performance: <10ms retrieval, 2-8s generation, grounded answers\n\nExperiment Generator: Few-shot prompting + template-guided synthesis\n\nNetwork Sync: 60 Hz updates, 45-120ms latency, imperceptible to users\n\nSetup: Ollama + Flask backend + Next.js frontend (fully local-first)")

# Slide 11: VR Results
print("  Slide 11: Results - VR Classroom Performance")
slide11 = copy_slide_and_modify(template_prs.slides[10], prs,
    title_text="Results: VR Classroom Performance & Scalability",
    content_text="Concurrency: 25 avatars rendered simultaneously\n\nFrame Rate: 60 FPS maintained on consumer GPUs (RTX 3060, RTX 4090)\n\nNetwork Latency: 45-120ms avatar sync (imperceptible to users)\n\nMemory Footprint: <100 MB VRAM for full classroom + environment\n\nAnimations: Idle detection (2s), breathing, swaying, blinking\n\nConclusion: Platform demonstrates commercial-grade performance for classroom deployment")

# Slide 12: AI Chat Results
print("  Slide 12: Results - AI Study Assistant (RAG)")
slide12 = copy_slide_and_modify(template_prs.slides[11], prs,
    title_text="Results: AI Study Assistant Quality & Accuracy",
    content_text="F1 Score Improvement: +376% (0.063 baseline -> 0.301 with RAG)\n\nFaithfulness Score: 0.664 (answers aligned with source material)\n\nPrecision@3: 0.85 (top-3 retrievals are relevant)\n\nSource Accuracy: 92% of citations are correct and supporting\n\nRetrieval Speed: <10ms average (instantaneous to user)\n\nUser Study (20 students): 18/20 prefer RAG over generic ChatGPT, 17/20 trust the citations")

# Slide 13: Simulations Results
print("  Slide 13: Results - Simulation Generation Quality")
slide13 = copy_slide_and_modify(template_prs.slides[12], prs,
    title_text="Results: AI-Generated Simulations Effectiveness",
    content_text="Functional Completeness: 28/48 (58%) perfect on first generation\n\nCode Quality: 46/48 (96%) valid compilable HTML/JavaScript\n\nComposite Quality Score: +136.7% improvement (3.91 baseline -> 8.52 guided)\n\nTemplate Detection: 100% accuracy across all 5 templates\n\nStudent Feedback: 14/15 students agree 'simulations help understanding'\n\n13/15 expressed desire for more AI-generated interactive experiments")

# Slide 14: Advantages
print("  Slide 14: Key Advantages & Contributions")
slide14 = copy_slide_and_modify(template_prs.slides[13], prs,
    title_text="Key Advantages & Research Contributions",
    content_text="First unified browser-based VR + AI learning platform (tightly integrated)\n\nLocal-first architecture (Ollama, no cloud, no API costs, privacy-preserved)\n\nEfficient for consumer hardware (60 FPS, 25+ users, <100 MB VRAM)\n\nTrustworthy AI (answers grounded in sources, citations provided)\n\nAccessible across devices (desktop, mobile, tablet, VR headsets)\n\nResearch-ready platform enabling rigorous learning outcome studies")

# Slide 15: Limitations & Future
print("  Slide 15: Limitations, Challenges & Future Directions")
slide15 = copy_slide_and_modify(template_prs.slides[14], prs,
    title_text="Limitations & Future Work",
    content_text="Current Limitations:\n• 7B models faster but less capable than 13B+ (upgrade path planned)\n• FAISS Flat Index scales to ~10k chunks (IVF for larger indices)\n• Limited long-term study (pilot: 15 students, 3 weeks)\n\nFuture Directions:\n• Rigged avatars, lip-sync, emotion detection\n• Spatial audio zones, multi-board sessions\n• Cross-institutional VR classrooms, federated learning\n• Neuroscience study: Does embodied presence improve learning outcomes?")

# Slide 16: Conclusion
print("  Slide 16: Conclusion")
slide16 = copy_slide_and_modify(template_prs.slides[15], prs,
    title_text="Conclusion",
    content_text="Remote education doesn't have to be passive or isolating.\n\nBy combining embodied presence (VR avatars), grounded AI (RAG), and instant experimentation (AI-generated simulations), we've created a platform that feels like real learning.\n\nKey Achievements:\n✓ Immersive ✓ Intelligent ✓ Accessible ✓ Local ✓ Open\n\nTry it today. Study it. Build on it.")

# Save
output_path = r"c:/Users/abhij/OneDrive/Apps/Desktop/edtech/EdTech_VR_AI_Presentation_Final.pptx"
prs.save(output_path)
print(f"\nSuccess! Created presentation with {len(prs.slides)} slides")
print(f"Saved to: EdTech_VR_AI_Presentation_Final.pptx")
