
import logging
from flask import Flask
from config import Config
from extensions import db, jwt, migrate
from flask_cors import CORS


def create_app():

    app = Flask(__name__)

    app.config.from_object(Config)

    # Verify database host without exposing credentials
    from sqlalchemy.engine import make_url
    print(
        "Flask database host:",
        make_url(app.config["SQLALCHEMY_DATABASE_URI"]).host
    )

    # Logging setup
    logging.basicConfig(
        level=logging.DEBUG,
        format='%(asctime)s [%(levelname)s] %(message)s'
    )

    # CORS configuration
    CORS(
        app,
        resources={
            r"/api/*": {
                "origins": [
                    "http://localhost:3000",
                    "http://127.0.0.1:5000"
                ]
            }
        },
        supports_credentials=True,
        methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"]
    )


    # Initialize extensions
    db.init_app(app)
    jwt.init_app(app)
    migrate.init_app(app, db)

    from app.users.routes import auth_bp
    app.register_blueprint(auth_bp, url_prefix="/api/auth")

    from app.repositories.evidence_routes import evidence_bp  # T-33
    app.register_blueprint(evidence_bp, url_prefix="/api/projects/<int:project_id>/evidence")

    from app.repositories.evidence_review_routes import evidence_reviews_bp  # S3-16
    app.register_blueprint(evidence_reviews_bp, url_prefix="/api/projects/<int:project_id>/evidence")

    from app.repositories.evidence_baseline_routes import evidence_baselines_bp  # S3-17
    app.register_blueprint(evidence_baselines_bp, url_prefix="/api/projects/<int:project_id>/evidence-baselines")

    from app.repositories.review_packet_routes import review_packet_bp  # S3-24
    app.register_blueprint(review_packet_bp, url_prefix="/api/projects/<int:project_id>/runs")

    from app.repositories.evidence_errors import register_error_handlers  # S3-18: readable database blocks
    register_error_handlers(app)

    from app.repositories.artifact_routes import artifacts_bp  # S2-32: /artifacts, /artifact-folders
    app.register_blueprint(artifacts_bp, url_prefix="/api/projects/<int:project_id>")
    from app.repositories.artifact_upload_routes import artifact_uploads_bp  # S3-37: upload, new version, download
    app.register_blueprint(artifact_uploads_bp, url_prefix="/api/projects/<int:project_id>")
    from app.repositories.artifact_review_routes import artifact_reviews_bp  # S3-38: review assignments
    app.register_blueprint(artifact_reviews_bp, url_prefix="/api/projects/<int:project_id>")
    from app.repositories.artifact_reviewing_routes import artifact_reviewing_bp  # S3-52, S3-53: review materials, draft / submit
    app.register_blueprint(artifact_reviewing_bp, url_prefix="/api/projects/<int:project_id>")
    from app.repositories.artifact_disposition_routes import artifact_dispositions_bp  # S3-54: lead disposition
    app.register_blueprint(artifact_dispositions_bp, url_prefix="/api/projects/<int:project_id>")
    from app.repositories.artifact_certify_routes import artifact_certify_bp  # S3-62: certify a Reviewed version
    app.register_blueprint(artifact_certify_bp, url_prefix="/api/projects/<int:project_id>")

    from app.repositories.certified_routes import certified_bp  # S2-32
    app.register_blueprint(certified_bp, url_prefix="/api/projects/<int:project_id>/certified-items")
    from app.repositories.certified_item_routes import certified_items_bp  # S3-68: viewer, download, withdraw
    app.register_blueprint(certified_items_bp, url_prefix="/api/projects/<int:project_id>/certified-items")

    from app.scope.routes import scope_bp  # S2-27
    app.register_blueprint(scope_bp, url_prefix="/api/projects/<int:project_id>/scope")

    from app.scope.workspace_routes import scope_workspaces_bp  # S2-31
    app.register_blueprint(scope_workspaces_bp, url_prefix="/api/projects/<int:project_id>/workspaces")

    from app.dashboard.routes import dashboard_bp  # S2-17
    app.register_blueprint(dashboard_bp, url_prefix="/api/projects/<int:project_id>/dashboard")

    from app.projects.routes import projects_bp  # S2-30
    app.register_blueprint(projects_bp, url_prefix="/api/projects")

    from app.projects.methodology_routes import methodology_bp  # S2-30
    app.register_blueprint(methodology_bp, url_prefix="/api/methodology-versions")

    from app.workspaces.routes import workspaces_bp  # S2-16
    app.register_blueprint(workspaces_bp, url_prefix="/api/projects/<int:project_id>/workspaces")

    with app.app_context():

        # Import ALL model modules here.
        from app.users.models import User
        from app.repositories import models as repository_models  # noqa: F401  (files, evidence, artifacts, certified)
        from app.core import models as core_models  # noqa: F401  (S2-30: clients, projects, capabilities)
        from app.workspaces import models as workspace_models  # noqa: F401  (S2-16: sme_tasks, issues)
        from app.repositories import models as repository_models  # noqa: F401  (T-32)
        from app.scope import models as scope_models  # noqa: F401  (S2-25)
        from app.dashboard import models as dashboard_models  # noqa: F401  (S2-17: project_capabilities, project_metrics)

        # Import your other model modules here.
        # Example:
        # from app.projects.models import Project
        # from app.systems.models import System

        logging.info("Database extensions initialized.")

    # CLI: flask --app run seed-repositories [--reset] [--project-code MMIS] [--user-id N]
    from app.repositories.seed import seed_repositories_command
    app.cli.add_command(seed_repositories_command)

    # CLI: flask --app run seed-scope [--reset]  (S2-25)
    from app.scope.seed import seed_scope_command
    app.cli.add_command(seed_scope_command)

    return app
