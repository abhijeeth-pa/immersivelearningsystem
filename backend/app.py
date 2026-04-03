"""
Backend API Server - FastAPI/Flask endpoints for chat and experiment generation
"""
import os
import logging
import json
from pathlib import Path

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

try:
    from flask import Flask, request, jsonify
    from flask_cors import CORS
    HAS_FLASK = True
except ImportError:
    HAS_FLASK = False
    logger.warning("Flask not installed. Install with: pip install flask flask-cors")

from config import DEBUG, API_HOST, API_PORT
from chat_with_notes.rag_query import ask_question
from chat_with_notes.data_extraction import process_pdf
from create_experiment.code_generator import CodeGenerator

# ============= FLASK APP INITIALIZATION =============

if HAS_FLASK:
    app = Flask(__name__)
    CORS(app)

    # Initialize code generator
    code_gen = CodeGenerator()

    # ============= HEALTH CHECK =============
    @app.route('/health', methods=['GET'])
    def health_check():
        return jsonify({
            "status": "ok",
            "service": "edtech-backend",
            "version": "1.0.0"
        })

    # ============= CHAT WITH NOTES - RAG ENDPOINTS =============

    @app.route('/chat/ask', methods=['POST'])
    def chat_ask():
        """
        RAG-based chat endpoint
        Retrieves relevant documents and generates answer using Mistral 7B
        """
        try:
            data = request.json or {}
            question = data.get('question', '').strip()

            if not question:
                return jsonify({"error": "Question is required"}), 400

            logger.info(f"Processing question: {question[:100]}...")

            result = ask_question(question)

            return jsonify(result), 200 if not result.get('error') else 500

        except Exception as e:
            logger.error(f"Chat error: {e}", exc_info=True)
            return jsonify({"error": str(e)}), 500

    @app.route('/chat/upload-pdf', methods=['POST'])
    def upload_pdf():
        """
        Upload and process PDF for RAG indexing
        Extracts text, chunks, embeds, and creates FAISS index
        """
        try:
            if 'file' not in request.files:
                return jsonify({"error": "No file provided"}), 400

            file = request.files['file']

            if not file.filename.endswith('.pdf'):
                return jsonify({"error": "Only PDF files are supported"}), 400

            # Save temporarily
            temp_path = f"/tmp/{file.filename}"
            file.save(temp_path)

            logger.info(f"Processing PDF: {file.filename}")

            # Process PDF
            result = process_pdf(temp_path)

            # Clean up
            if os.path.exists(temp_path):
                os.remove(temp_path)

            return jsonify(result), 200 if result.get('success') else 500

        except Exception as e:
            logger.error(f"PDF upload error: {e}", exc_info=True)
            return jsonify({"error": str(e)}), 500

    # ============= EXPERIMENT GENERATION ENDPOINTS =============

    @app.route('/experiments/templates', methods=['GET'])
    def get_templates():
        """Get available experiment templates"""
        try:
            templates = code_gen.get_available_templates()
            return jsonify({"templates": templates}), 200
        except Exception as e:
            logger.error(f"Error getting templates: {e}")
            return jsonify({"error": str(e)}), 500

    @app.route('/experiments/generate', methods=['POST'])
    def generate_experiment():
        """
        One-shot endpoint: prompt -> config -> HTML
        Combines config and HTML generation using Qwen 2.5-Coder 7B via Ollama
        """
        try:
            from create_experiment.prompt_engine import PromptEngine
            from create_experiment.validator import ConfigValidator
            from create_experiment.ollama_client import OllamaClient

            data = request.json or {}
            prompt = data.get('prompt', '').strip()
            title = data.get('title', '').strip()
            description = data.get('description', '').strip()

            if not prompt:
                return jsonify({"error": "Prompt is required"}), 400

            logger.info(f"Full generation pipeline: {prompt[:100]}...")

            # Initialize services
            prompt_engine = PromptEngine()
            validator = ConfigValidator()
            ollama_client = OllamaClient()

            # Step 1: Build AI prompt
            ai_prompt = prompt_engine.build_prompt(
                user_prompt=prompt,
                title=title,
                description=description
            )

            # Step 2: Generate config using Qwen 2.5-Coder
            logger.info("Calling Ollama (Qwen 2.5-Coder)...")
            raw_response = ollama_client.generate_sync(ai_prompt)

            # Step 3: Extract JSON config
            config_dict = prompt_engine.extract_json(raw_response)
            if not config_dict:
                logger.warning("Could not parse AI response as JSON")
                return jsonify({
                    "success": False,
                    "error": "Could not parse configuration from AI response",
                    "suggestions": [
                        "Try being more specific in your description",
                        "Use keywords: network, particles, flocking, waves, sort, tree",
                        "Example: 'Create a network simulation with 10 nodes'"
                    ]
                }), 400

            # Step 4: Validate configuration
            is_valid, error_msg = validator.validate(config_dict)
            if not is_valid:
                logger.warning(f"Invalid config: {error_msg}")
                return jsonify({
                    "success": False,
                    "error": f"Invalid configuration: {error_msg}"
                }), 400

            # Step 5: Generate HTML code
            logger.info(f"Generating HTML for template: {config_dict.get('template')}...")
            html = code_gen.generate_html(config_dict)

            if not html:
                return jsonify({
                    "success": False,
                    "error": "Failed to generate HTML code"
                }), 500

            logger.info("✓ Experiment generated successfully")

            return jsonify({
                "success": True,
                "template": config_dict.get("template"),
                "title": config_dict.get("title"),
                "description": config_dict.get("description"),
                "config": config_dict,
                "html": html
            }), 200

        except Exception as e:
            logger.error(f"Full generation error: {e}", exc_info=True)
            return jsonify({
                "success": False,
                "error": str(e)
            }), 500

    # ============= ERROR HANDLERS =============

    @app.errorhandler(404)
    def not_found(error):
        return jsonify({"error": "Endpoint not found"}), 404

    @app.errorhandler(500)
    def internal_error(error):
        return jsonify({"error": "Internal server error"}), 500

    # ============= STARTUP =============

    if __name__ == "__main__":
        logger.info(f"🚀 Starting EdTech Backend")
        logger.info(f"   Host: {API_HOST}")
        logger.info(f"   Port: {API_PORT}")
        logger.info(f"   Debug: {DEBUG}")
        logger.info(f"")
        logger.info(f"Endpoints:")
        logger.info(f"  POST /chat/ask - Ask RAG question")
        logger.info(f"  POST /chat/upload-pdf - Upload PDF for indexing")
        logger.info(f"  GET  /experiment/templates - List templates")
        logger.info(f"  POST /experiment/generate-config - Generate config")
        logger.info(f"  POST /experiment/generate-html - Generate HTML")
        logger.info(f"  POST /experiment/generate - Full pipeline")
        logger.info(f"")

        app.run(host=API_HOST, port=API_PORT, debug=DEBUG)

else:
    logger.error("Flask not available. Install dependencies: pip install -r requirements.txt")
