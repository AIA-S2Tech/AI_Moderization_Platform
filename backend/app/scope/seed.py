# Demo scope history for dev and demo (S2-25).
#
#   flask --app run seed-scope            # adds the rows if the project has no scope yet
#   flask --app run seed-scope --reset    # removes the project's scope rows first
#
# The Database Design v2 script (S2-15) already creates the sample project MMIS and seeds
# methodology v1.0, its 13 deliverables, their actions and prerequisites. This command adds only
# what the script doesn't have – values from the frontend mock data (frontend/src/mocks/scope.js):
#   the scope versions v1.0 Superseded → v1.1 Active → v1.2 Draft and their deliverables;
#   the status of each deliverable in the active scope (5 of 8 complete).
# It also fills the project's methodology_version_id, which the script leaves empty.
# Scope versions need a requesting / authorizing user, so the first user in the users table is used.
# A COMPLETE deliverable is linked to the project's certified item with the same name, if there is one.

import json
from datetime import date, datetime, timezone
from pathlib import Path

import click

from extensions import db
from app.core.models import Project
from app.users.models import User
from app.scope.models import (
    Deliverable,
    MethodologyVersion,
    ProjectDeliverable,
    ProjectScopeItem,
    ProjectScopeVersion,
)

SEED_FILE = Path(__file__).with_name("seed_data.json")


def _load():
    return json.loads(SEED_FILE.read_text(encoding="utf-8"))


def clear_project_scope(project):
    """Delete the project's scope versions, items and deliverable statuses."""
    project.active_scope_version_id = None
    db.session.flush()
    ProjectDeliverable.query.filter_by(project_id=project.id).delete(synchronize_session=False)
    version_ids = db.session.query(ProjectScopeVersion.id).filter_by(project_id=project.id)
    ProjectScopeItem.query.filter(ProjectScopeItem.scope_version_id.in_(version_ids)).delete(
        synchronize_session=False
    )
    ProjectScopeVersion.query.filter_by(project_id=project.id).update(
        {ProjectScopeVersion.supersedes_version_id: None}, synchronize_session=False
    )
    ProjectScopeVersion.query.filter_by(project_id=project.id).delete(synchronize_session=False)


def _certified_items_by_name(project_id):
    rows = db.session.execute(
        db.text("SELECT name, id FROM certified_items WHERE project_id = :project_id"),
        {"project_id": project_id},
    )
    return dict(rows.all())


def seed_scope_history(data, project, user_id):
    """Scope versions v1.0 → v1.2 and the status of each deliverable in the active scope."""
    deliverables = {
        d.code: d for d in Deliverable.query.filter_by(methodology_version_id=project.methodology_version_id)
    }
    missing = {code for row in data["scope_versions"] for code in row["deliverables"]} - deliverables.keys()
    if missing:
        raise click.ClickException(
            f"Deliverables not found for project {project.code}: {', '.join(sorted(missing))}. "
            "Run the Database Design v2 script (S2-15) first."
        )

    previous = None
    for number, scope_row in enumerate(data["scope_versions"], start=1):
        effective = date.fromisoformat(scope_row["effective_date"]) if scope_row["effective_date"] else None
        authorized = scope_row["status"] != "DRAFT"
        scope = ProjectScopeVersion(
            project_id=project.id,
            version_no=number,
            version_label=scope_row["version_label"],
            methodology_version_id=project.methodology_version_id,
            status=scope_row["status"],
            title=scope_row["title"],
            reason=scope_row["reason"],
            effective_date=effective,
            requested_by=user_id,
            # Authorized versions were authorized on their effective date.
            authorized_by=user_id if authorized else None,
            authorized_at=datetime.combine(effective, datetime.min.time(), timezone.utc) if authorized else None,
            supersedes_version_id=previous.id if previous and authorized else None,
        )
        scope.items = [ProjectScopeItem(deliverable=deliverables[code]) for code in scope_row["deliverables"]]
        db.session.add(scope)
        db.session.flush()
        if scope.status == "ACTIVE":
            project.active_scope_version_id = scope.id
        if authorized:
            previous = scope

    certified_by_name = _certified_items_by_name(project.id)
    for code, status in data["deliverable_statuses"].items():
        deliverable = deliverables[code]
        complete = status == "COMPLETE"
        db.session.add(
            ProjectDeliverable(
                project_id=project.id,
                deliverable=deliverable,
                status=status,
                certified_item_id=certified_by_name.get(deliverable.name) if complete else None,
                completed_at=datetime.now(timezone.utc) if complete else None,
            )
        )
    return len(data["scope_versions"])


@click.command("seed-scope")
@click.option("--reset", is_flag=True, help="Delete the project's scope rows before seeding.")
def seed_scope_command(reset):
    """Load the demo scope history for the sample project (dev and demo only)."""
    data = _load()
    project = Project.query.filter_by(code=data["project_code"]).first()
    if not project:
        raise click.ClickException(
            f"Project {data['project_code']} not found. Run the Database Design v2 script (S2-15) first."
        )
    if not project.methodology_version_id:
        # The script inserts the project before methodology_version_id exists, so it is empty.
        # Fill it from the project's methodology_version label (e.g. "v1.0").
        version = MethodologyVersion.query.filter_by(version_label=project.methodology_version).first()
        if not version:
            raise click.ClickException(f"Methodology version {project.methodology_version} not found.")
        project.methodology_version_id = version.id

    if reset:
        clear_project_scope(project)
    elif ProjectScopeVersion.query.filter_by(project_id=project.id).first():
        click.echo(f"Project {project.code} already has scope data - nothing added. Use --reset to reload.")
        return

    user = User.query.order_by(User.id).first()
    if not user:
        raise click.ClickException("No users yet. Create a user, then run seed-scope again.")

    versions = seed_scope_history(data, project, user.id)
    db.session.commit()
    click.echo(
        f"Seeded project {project.code} with {versions} scope versions "
        f"(requested / authorized by user {user.id})."
    )
