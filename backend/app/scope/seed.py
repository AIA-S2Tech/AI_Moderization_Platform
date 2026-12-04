# Seed data for the project scope tables (S2-25).
#
#   flask --app run seed-scope            # adds the rows if they are not there yet
#   flask --app run seed-scope --reset    # removes the demo project's scope rows first
#
# Rows come from seed_data.json – the same values as the frontend scope config and mock
# data (frontend/src/config/methodology.js, frontend/src/mocks/scope.js):
#   methodology v1.0 (published) with its 13 deliverables, their actions and prerequisites;
#   the demo project "Eligibility Modernization" (id 1, the project the repository seed uses);
#   its scope history v1.0 Superseded → v1.1 Active → v1.2 Draft;
#   the status of each deliverable in the active scope (5 of 8 complete).
# A Complete deliverable is linked to the project's certified item with the same name,
# when the repository seed (flask --app run seed-repositories) has added one.

import json
from datetime import date, datetime
from pathlib import Path

import click

from extensions import db
from app.repositories.models import CertifiedItem
from app.scope.models import (
    Deliverable,
    DeliverableAction,
    DeliverablePrerequisite,
    MethodologyVersion,
    Project,
    ProjectDeliverable,
    ProjectScopeItem,
    ProjectScopeVersion,
)

SEED_FILE = Path(__file__).with_name("seed_data.json")

# The demo project the frontend shows (same id as the repository seed).
DEFAULT_PROJECT_ID = 1


def _load():
    return json.loads(SEED_FILE.read_text(encoding="utf-8"))


def seed_methodology(data):
    """Methodology versions and their deliverables. Skips a version that already exists."""
    added = 0
    for version_row in data["methodology_versions"]:
        if MethodologyVersion.query.filter_by(label=version_row["label"]).first():
            continue
        version = MethodologyVersion(label=version_row["label"], status=version_row["status"])
        db.session.add(version)

        by_code = {}
        for order, row in enumerate(data["deliverables"], start=1):
            deliverable = Deliverable(
                code=row["code"], name=row["name"], capability=row["capability"], sort_order=order
            )
            deliverable.actions = [DeliverableAction(action_key=key) for key in row["actions"]]
            version.deliverables.append(deliverable)
            by_code[row["code"]] = deliverable
            added += 1
        db.session.flush()

        for row in data["deliverables"]:
            for prereq in row["prerequisites"]:
                db.session.add(
                    DeliverablePrerequisite(
                        deliverable_id=by_code[row["code"]].id,
                        prerequisite_id=by_code[prereq["code"]].id,
                        is_required=prereq["required"],
                    )
                )
    return added


def clear_project_scope(project_id):
    """Delete the project's scope versions, items and deliverable statuses."""
    ProjectDeliverable.query.filter_by(project_id=project_id).delete(synchronize_session=False)
    version_ids = db.session.query(ProjectScopeVersion.id).filter_by(project_id=project_id)
    ProjectScopeItem.query.filter(ProjectScopeItem.scope_version_id.in_(version_ids)).delete(
        synchronize_session=False
    )
    ProjectScopeVersion.query.filter_by(project_id=project_id).delete(synchronize_session=False)


def seed_project(data, project_id=DEFAULT_PROJECT_ID):
    """The demo project, its scope history and deliverable statuses."""
    row = data["project"]
    version = MethodologyVersion.query.filter_by(label=row["methodology_version"]).one()
    deliverables = {d.code: d for d in version.deliverables}

    project = db.session.get(Project, project_id)
    if not project:
        project = Project(id=project_id)
        db.session.add(project)
    project.client = row["client"]
    project.name = row["name"]
    project.system = row["system"]
    project.methodology_version_id = version.id
    project.status = row["status"]
    db.session.flush()
    # The id was set by hand – move the id sequence past it so new projects don't clash.
    db.session.execute(
        db.text("SELECT setval(pg_get_serial_sequence('projects', 'id'), (SELECT MAX(id) FROM projects))")
    )

    for scope_row in data["scope_versions"]:
        effective = date.fromisoformat(scope_row["effective_date"]) if scope_row["effective_date"] else None
        scope = ProjectScopeVersion(
            project_id=project.id,
            version_label=scope_row["version_label"],
            status=scope_row["status"],
            reason=scope_row["reason"],
            effective_date=effective,
            # Authorized versions were authorized on their effective date.
            authorized_at=datetime.combine(effective, datetime.min.time()) if effective else None,
        )
        scope.items = [ProjectScopeItem(deliverable=deliverables[code]) for code in scope_row["deliverables"]]
        db.session.add(scope)

    certified_by_name = {
        item.name: item.id for item in CertifiedItem.query.filter_by(project_id=project.id)
    }
    for code, status in data["deliverable_statuses"].items():
        deliverable = deliverables[code]
        db.session.add(
            ProjectDeliverable(
                project_id=project.id,
                deliverable=deliverable,
                status=status,
                certified_item_id=certified_by_name.get(deliverable.name) if status == "Complete" else None,
            )
        )
    return len(data["scope_versions"])


@click.command("seed-scope")
@click.option("--reset", is_flag=True, help="Delete the demo project's scope rows before seeding.")
def seed_scope_command(reset):
    """Load the project scope seed data (methodology, deliverables, demo project scope)."""
    data = _load()
    added = seed_methodology(data)

    if reset:
        clear_project_scope(DEFAULT_PROJECT_ID)
    elif ProjectScopeVersion.query.filter_by(project_id=DEFAULT_PROJECT_ID).first():
        db.session.commit()
        click.echo(
            f"Added {added} deliverables. Project {DEFAULT_PROJECT_ID} already has scope data - "
            "nothing else added. Use --reset to reload."
        )
        return

    versions = seed_project(data)
    db.session.commit()
    click.echo(
        f"Seeded {added} deliverables and project {DEFAULT_PROJECT_ID} with {versions} scope versions."
    )
